#![cfg_attr(windows, windows_subsystem = "windows")]
mod http;
include!("cloud.rs");
mod positiva;
mod policy;
mod provider;
mod settings;

use http::{Request, Response};
use policy::{Control, Outcome, Source};
use serde_json::json;
use std::{
    io::{Read,Write,Cursor},
    collections::HashMap,
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

struct App {
    secret: String,
    control: Mutex<Control>,
    settings: Mutex<settings::Config>,
    client: OnceLock<Option<reqwest::blocking::Client>>,
    stop: AtomicBool,
    active: AtomicUsize,
}
impl App {
    fn new() -> Result<Self, &'static str> {
        let mut bytes = [0u8; 16];
        getrandom::fill(&mut bytes).map_err(|_| "No se pudo crear la sesión local.")?;
        let secret = format!("{:032x}", u128::from_le_bytes(bytes));
        Ok(Self {
            secret,
            control: Mutex::default(),
            settings: Mutex::new(settings::Config::start()),
            client: OnceLock::new(),
            stop: AtomicBool::new(false),
            active: AtomicUsize::new(0),
        })
    }
    fn begin(&self, s: Source) -> Result<u64, Response> {
        self.control
            .lock()
            .unwrap()
            .begin(s, Instant::now())
            .map_err(|e| Response::wait(e.reason, e.seconds))
    }
    fn finish(&self, s: Source, lease: u64, out: Outcome) -> bool {
        self.control
            .lock()
            .unwrap()
            .finish(s, lease, out, Instant::now())
    }
    fn api(
        &self,
        soat: bool,
        body: &str,
        query: impl FnOnce(Source, &str, &str) -> provider::Reply,
    ) -> Response {
        let Some((rev, plate)) = body.split_once(' ') else {
            return Response::error(400, "entrada");
        };
        if !provider::valid_plate(plate) {
            return Response::error(400, "entrada");
        }
        let (partner, key, version) = {
            let cfg = self.settings.lock().unwrap();
            if cfg.local_test {
                return Response::error(403, "prueba");
            }
            if rev.parse::<u64>().ok() != Some(cfg.revision) {
                return Response::error(409, "cambio");
            }
            let Some(p) = cfg.next() else {
                return Response::data(402, json!({"error":"sin_saldo","config":cfg.status()}));
            };
            (p, cfg.key(p).to_owned(), cfg.revision)
        };
        let src = partner.route(soat);
        let lease = match self.begin(src) {
            Ok(id) => id,
            Err(e) => return e,
        };
        // No setup or control locks during the external request.
        let reply = query(src, plate, &key);
        self.finish(
            src,
            lease,
            reply.result.as_ref().err().copied().unwrap_or(Outcome::Ok),
        );
        let mut cfg = self.settings.lock().unwrap();
        if cfg.revision != version {
            return Response::error(409, "cambio");
        }
        cfg.balance(partner, reply.remaining);
        let info = cfg.status();
        let issue = |code, why: &str| {
            Response::data(
                code,
                json!({"error":why,"provider":partner.id(),"config":info}),
            )
        };
        match reply.result {
            Ok(value) => Response::data(
                200,
                json!({"data":value,"provider":partner.id(),"config":info}),
            ),
            Err(Outcome::Limited(wait)) => Response::wait("limite", wait),
            Err(Outcome::Exhausted) => issue(402, "sin_saldo"),
            Err(Outcome::Empty) => issue(404, "vacio"),
            Err(Outcome::Partial) => issue(422, "parcial"),
            Err(Outcome::Credentials) => issue(403, "credencial"),
            Err(_) => issue(502, "proveedor"),
        }
    }
    fn handle(&self, req: Request) -> Response {
        if !req.post {
            if req.path == "/session" && req.session == "app" {
                return Response::token(&self.secret);
            }
            return http::asset(&req.path);
        }
        if req.session != self.secret {
            return Response::error(403, "sesion");
        }
        let ok = || Response::data(200, json!({"ok":true}));
        match req.path.as_str() {
            "/exit" => {
                self.stop.store(true, Ordering::Release);
                ok()
            }
            "/positiva" => match positiva::plan(&req.body) {
                Some(plan) => Response::data(200, plan),
                None => Response::error(400, "ficha"),
            },
            "/activity" => {
                Response::data(200, self.control.lock().unwrap().snapshot(Instant::now()))
            }
            "/permit" => {
                let Some(source) = Source::portal(&req.body) else {
                    return Response::error(400, "fuente");
                };
                match self.begin(source) {
                    Ok(lease) => Response::data(200, json!({"lease":lease})),
                    Err(e) => e,
                }
            }
            "/end" => {
                let mut p = req.body.split(' ');
                let Some(s) = p.next().and_then(Source::portal) else {
                    return Response::error(400, "fuente");
                };
                let Some(n) = p.next().and_then(|n| n.parse::<u64>().ok()) else {
                    return Response::error(400, "numero");
                };
                let Some(out) = p.next().and_then(Outcome::portal) else {
                    return Response::error(400, "estado");
                };
                if p.next().is_some() {
                    return Response::error(400, "formato");
                }
                if self.finish(s, n, out) {
                    ok()
                } else {
                    Response::error(409, "caducada")
                }
            }
            "/config" => {
                let mut cfg = self.settings.lock().unwrap();
                if !req.body.is_empty() {
                    let Ok(v) = serde_json::from_str(&req.body) else {
                        return Response::error(400, "entrada");
                    };
                    if let Err(code) = cfg.apply(&v) {
                        return Response::error(if code == "cambio" { 409 } else { 400 }, code);
                    }
                }
                Response::data(200, cfg.status())
            }
            "/placa" | "/soat" => self.api(req.path == "/soat", &req.body, |s, plate, key| {
                let client = self.client.get_or_init(|| provider::client().ok());
                match client {
                    Some(c) => provider::lookup(c, s, plate, key),
                    None => provider::Reply::error(Outcome::Failed),
                }
            }),
            _ => Response::error(404, "ruta"),
        }
    }
}

