type Sessions = Mutex<HashMap<String,(Instant,Arc<App>)>>;
fn connector(origin:&str)->Vec<u8>{
    let mut zip=zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name,content) in [
        ("manifest.json",include_str!("../Conector/manifest.json")),
        ("local.js",include_str!("../Conector/local.js")),
        ("worker.js",include_str!("../Conector/worker.js")),
        ("forms.js",include_str!("../Conector/forms.js")),
    ] {
        zip.start_file(format!("Conector/{name}"),zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored)).unwrap();
        zip.write_all(content.replace("__ORIGIN__",origin).as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}
fn header<'a>(r:&'a tiny_http::Request,k:&'static str)->&'a str{
    r.headers().iter().find(|h|h.field.equiv(k)).map(|h|h.value.as_str()).unwrap_or("")
}
fn route(r:&mut tiny_http::Request,sessions:&Sessions,origin:&str,zip:&'static [u8])->Response{
    use tiny_http::Method;
    let path=r.url().split('?').next().unwrap_or("").to_owned();
    if path=="/health" {return Response::data(200,json!({"ok":true}))}
    let session=header(r,"X-Josh").to_owned();
    if matches!(r.method(),Method::Get|Method::Head) {
        if path=="/Conector.zip" {return Response{status:200,kind:"application/zip",body:std::borrow::Cow::Borrowed(zip),retry:None}}
        if path!="/session" {return http::asset(&path)}
        if session!="app" {return Response::error(403,"sesion")}
        let mut pool=sessions.lock().unwrap();
        if pool.len()>=512 {return Response::wait("limite",30)}
        let Ok(app)=App::new() else {return Response::error(503,"sesion")};
        let token=app.secret.clone();
        pool.insert(token.clone(),(Instant::now(),Arc::new(app)));
        return Response::token(&token)
    }
    if r.method()!=&Method::Post||header(r,"Origin")!=origin{return Response::error(403,"origen")}
    let app={
        let mut pool=sessions.lock().unwrap();
        let Some((last,app))=pool.get_mut(&session) else {return Response::error(403,"sesion")};
        if last.elapsed().as_secs()>=1800 {return Response::error(403,"sesion")}
        *last=Instant::now();app.clone()
    };
    if path=="/exit" {
        sessions.lock().unwrap().remove(&session);
        return Response::data(200,json!({"ok":true}))
    }
    let mut body=String::new();
    if r.as_reader().take(4097).read_to_string(&mut body).is_err()||body.len()>4096{return Response::error(400,"entrada")}
    app.handle(Request{post:true,path,body,session})
}
fn main(){
    let port=std::env::var("PORT").unwrap_or_else(|_|"10000".into());
    let origin=std::env::var("RENDER_EXTERNAL_URL").unwrap_or_else(|_|format!("http://127.0.0.1:{port}")).trim_end_matches('/').to_owned();
    let zip:&'static [u8]=Box::leak(connector(&origin).into_boxed_slice());
    let server=Arc::new(tiny_http::Server::http(format!("0.0.0.0:{port}")).unwrap());
    let sessions=Arc::new(Sessions::default());
    for _ in 0..8{
        let (s,pool,base)=(server.clone(),sessions.clone(),origin.clone());
        thread::spawn(move||for mut r in s.incoming_requests(){
            let out=route(&mut r,&pool,&base,zip);
            let mut response=tiny_http::Response::from_data(out.body.into_owned()).with_status_code(out.status);
            for (k,v) in [
                ("Content-Type",out.kind),("Cache-Control","no-store"),("X-Content-Type-Options","nosniff"),
                ("Referrer-Policy","no-referrer"),("Cross-Origin-Resource-Policy","same-origin"),
                ("Content-Security-Policy","default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; worker-src 'self' blob:")
            ]{response.add_header(tiny_http::Header::from_bytes(k.as_bytes(),v.as_bytes()).unwrap())}
            if let Some(n)=out.retry {response.add_header(tiny_http::Header::from_bytes("Retry-After",n.to_string()).unwrap())}
            let _=r.respond(response);
        });
    }
    println!("JOSH SOAT listo en {port}");
    loop{thread::sleep(Duration::from_secs(30));sessions.lock().unwrap().retain(|_,(last,_)|last.elapsed().as_secs()<1800);}
}
