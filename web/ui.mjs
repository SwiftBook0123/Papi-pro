import {vendors,runApis,summary,balance,fallbackActive} from './providers.mjs';
import {plate,dni,parseSoat,vehicle,elDni,norm,brokerData,excelHTML,copyRows,provider,compare,training,historyFor,classify,statusDate,dateKey,todayPE,supplement} from './core.mjs';
import {stopOCR,loadFile} from './documents.mjs';
import {reviewedVin} from './core.mjs';
const $=id=>document.getElementById(id),q=sel=>document.querySelector(sel),all=sel=>[...document.querySelectorAll(sel)];
const names={sunarp:'SUNARP',soat:'La Positiva',dni:'ElDNI',broker:'Corredores'};
const nice={marca:'marca',modelo:'modelo',serie:'serie',anio:'año',asientos:'asientos',sede:'sede',situacion:'estado'};
let session,model,index,archive=[],trainingNow=false,indexStop=false,connected=false,mode='manual',explicit=false;
let state,timer,toastTime,importKey,importJob=0,rowsToCopy=[],controller;
const bridge=d=>window.postMessage({bridge:'josh-req',...d},location.origin);
const message=(text,warn=false)=>{$('message').textContent=text;$('message').className=warn?'issue':''};
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const leases=new Map();
// Preserve the order of local events even when several portals return at once.
let reports=Promise.resolve();
function reason(value){
 const wait=Number(value?.retry)||0;
 switch(value?.error){
  case 'sesion':return 'Sesión caducada. Recarga esta página.';
  case 'credencial':return 'Clave rechazada. Revisa Configuración.';
  case 'clave':return 'Revisa el formato de la clave.';
  case 'principal':return 'Agrega una clave al proveedor principal.';
  case 'repetida':return 'Usa una clave propia de cada proveedor.';
  case 'cambio':return 'Otra pestaña cambió la configuración. Recarga JOSH.';
  case 'almacen':return 'No se pudo actualizar el Administrador de credenciales de Windows.';
  case 'vacio':return 'Sin resultados del proveedor.';
  case 'parcial':return 'La respuesta no confirma los datos del vehículo.';
  case 'en_curso':return 'Ya hay una consulta en curso. Revisa las otras pestañas de JOSH.';
  case 'intervalo':case 'pausa':case 'limite':return 'Espera '+wait+' s antes de reintentar.';
  default:return 'Servicio no disponible. Verifica la conexión.';
 }
}
async function localRequest(path,body='',other={}){
 if(!session)throw Error('Vuelve a abrir JOSH para iniciar la sesión.');
 const r=await fetch(path,{method:'POST',body,keepalive:true,headers:{'X-Josh':session,...other}});
 let payload;try{payload=await r.json()}catch{throw Error('El servidor no respondió correctamente.')}
 if(!r.ok)throw Error(reason(payload));
 return payload
}
function report(id,k,result){
 const key=id+'|'+k,lease=leases.get(key);
 if(!lease)return;
 if(result!=='human')leases.delete(key);
 reports=reports.then(()=>localRequest('/end',[k,lease,result].join(' '))).catch(()=>{})
}
async function requestTabs(id,keys){
 await reports;
 if(id!==state.id)return;
 const allowed=await Promise.all(keys.map(async key=>{
   try{
    const info=await localRequest('/permit',key);
    if(!Number.isSafeInteger(info.lease)||info.lease<=0)throw Error('Versión local incompatible.');
    leases.set(id+'|'+key,info.lease);
    if(id!==state.id||!state.pending.has(key)){report(id,key,'cancel');return null}
    return key
   }catch(err){
    if(id===state.id&&state.pending.has(key))settle(key,null,err.message);
    return null
   }
 }));
 if(id!==state.id)return;
 const auto=allowed.filter(k=>k&&state.pending.has(k));
 let plan;
 if(auto.includes('broker')){
   const v=compare(state.data.sunarp,edited()).combined;
   try{plan=await localRequest('/positiva',JSON.stringify({placa:state.p}));plan.fields={serie:v.serie,marca:v.marca,modelo:v.modelo,anio:v.anio,asientos:v.asientos||(state.data.soat?.serie===v.serie?state.data.soat.asientos:null),clase:$('vehicleClass').value.trim(),uso:$('vehicleUse').value.trim()||state.data.soat?.uso,zona:$('vehicleZone').value.trim()}}
   catch{if(id===state.id)settle('broker',null,'Revisa placa, serie, DNI y versión del servidor de JOSH.');return}
   if(id!==state.id||!state.pending.has('broker'))return
 }
 if(auto.length)bridge({plan,caseId:state.caseId,action:'start',id,keys:auto,placa:state.p,dni:auto.includes('dni')||auto.includes('broker')?state.doc:''})
}
function focusSource(key){bridge({action:'focus',key,id:state.id})}
$('brokerFocus').onclick=()=>focusSource('broker');
window.addEventListener('pagehide',()=>{if(state?.pending.size)stop()});
function clearCase(){
 if(state)bridge({action:'cancel',id:state.id});
 clearTimeout(timer);controller?.abort();
 for(const k of ['vehicleClass','vehicleUse','vehicleZone'])$(k).value='';
 state={p:'',caseId:crypto.randomUUID(),id:crypto.randomUUID(),doc:'',data:{},statuses:{},manual:new Set(),pending:new Set(),amount:''};

 $('details').open=false;message('');draw()
}
let config={revision:0,primary:'llami',fallback:true,active:null,mode:'auto',llami:{},json:{}};
const dropKeys=new Set();
function method(){

 $('setup').hidden=connected;
 $('bridgeState').textContent=connected?'Conector activo':'Conector pendiente';
 $('linkLight').dataset.link=String(connected);
 $('bridgeHelp').textContent=connected?'La Positiva y ElDNI se consultan automáticamente. En SUNARP, pulsa «Realizar búsqueda».':'Para buscar el DNI en ElDNI, activa el conector en Chrome.';
 q('input[value="bridge"]').disabled=!connected
}
function adopt(cfg){
 config=cfg;
 explicit=cfg.mode==='api';
 mode=explicit?cfg.mode:connected?'bridge':'manual';
 method()
}
const apiIds=Object.keys(vendors);
const tokenValue=p=>$(p+'Key').value.trim().replace(/^Bearer\s+/i,'').trim();
const available=p=>!!tokenValue(p)||(config[p].ready&&!dropKeys.has(p));
function preview(){
 const selected=q('input[name=method]:checked')?.value;
 const via=selected==='api',main=$('primaryApi').value;
 $('apiPrefs').hidden=!via;
 $('methodInfo').hidden=via;
 $('methodInfo').textContent=selected==='bridge'?'JOSH consulta La Positiva y ElDNI automáticamente. En SUNARP completa la verificación si aparece y pulsa «Realizar búsqueda». No se usan créditos de API.':'Configura tu proveedor.';
 for(const p of apiIds){
  const isMain=p===main;
  $(p+'Card').dataset.main=String(isMain);
  $(p+'Role').textContent=isMain?'Principal':$('fallback').checked?'Respaldo':'Inactivo';
  $(p+'Clear').hidden=!available(p);
  $(p+'Status').textContent=tokenValue(p)?'Clave nueva al guardar':dropKeys.has(p)?'Se quitará al guardar':balance(config,p);
  $(p+'Key').placeholder=config[p].ready&&!dropKeys.has(p)?'••••••••   Sustituir clave':'Pega tu clave de '+vendors[p];
 }
 $('fallbackHint').textContent=!$('fallback').checked?'Solo se usará el proveedor principal.':apiIds.every(available)?'Cada API recibe solo la placa. El cambio se limita a la consulta pendiente.':'Agrega ambas claves para activar el cambio automático.';
 $('resetLine').hidden=!apiIds.some(p=>config[p].balance!=null);
 const configured=apiIds.some(available);
 $('forgetAll').hidden=(!config.storageIssue&&!apiIds.some(p=>config[p].ready))||apiIds.every(p=>dropKeys.has(p));
 $('forgetAll').textContent=config.storageIssue?'Eliminar la configuración guardada en Windows':'Eliminar ambas claves';
 $('rememberLine').hidden=!config.canRemember||(!via&&!configured);
 $('privacyNote').textContent=via||configured?($('remember').checked?'Las claves se guardarán en tu perfil de Windows.':config.remember?'Al guardar, se quitarán las claves de Windows.':'Las claves se envían por HTTPS al servidor para consultar al proveedor y se conservan en memoria hasta salir o tras 30 minutos de inactividad.'):'';
}
function openMode(){
 if(state.pending.size||!session)return;
 method();dropKeys.clear();
 q('input[value="'+(mode==="manual"?"bridge":mode)+'"]').checked=true;
 $('primaryApi').value=config.primary;
 $('fallback').checked=config.fallback||!apiIds.every(p=>config[p].ready);
 $('remember').checked=!!config.remember;
 $('resetBalance').checked=false;
 $('how').open=!connected;
 for(const p of apiIds)$(p+'Key').value='';
 $('configError').textContent=config.storageIssue?'No se pudo leer la configuración de Windows. Comprueba las claves antes de guardarlas.':'';
 preview();dialog('Configuración de consultas','settings')
}
$('forgetAll').onclick=()=>{
 for(const p of apiIds){dropKeys.add(p);$(p+'Key').value=''}
 $('remember').checked=false;
 q('input[value="'+('bridge')+'"]').checked=true;
 preview();$('configError').textContent='Las claves se eliminarán al guardar. Cierra esta ventana para cancelar.'
};
function clearInputs(){for(const p of apiIds)$(p+'Key').value=''}
for(const p of apiIds){
 $(p+'Key').oninput=preview;
 $(p+'Clear').onclick=()=>{dropKeys.add(p);$(p+'Key').value='';preview()};
}
all('input[name=method]').forEach(r=>r.onchange=preview);
for(const k of ['primaryApi','fallback','remember'])$(k).onchange=preview;
$('saveMode').onclick=async()=>{
 const selected=q('input[name=method]:checked')?.value,primary=$('primaryApi').value;
 if(!selected||state.pending.size)return;
 if(!connected){$('configError').textContent='Instala el conector y recarga la página.';return}
 const payload={revision:config.revision,mode:selected,primary,remember:$('remember').checked,fallback:$('fallback').checked,reset:$('resetBalance').checked};
 $('configError').textContent='';
 if(selected==='api'&&!available(primary)){
   $('configError').textContent='Pega tu clave de '+vendors[primary]+' o cambia el proveedor principal.';
   $(primary+'Key').focus();return
 }
 for(const p of apiIds){
  const key=tokenValue(p);
  if(key&&selected==='api'){
   if(!/^[!-~]{5,900}$/.test(key)){
    $('configError').textContent='Revisa la clave de '+vendors[p]+'. No debe incluir espacios.';
    $(p+'Key').focus();return
   }
   payload[p]=key
  }else if(dropKeys.has(p))payload[p]=null
 }
 if(config.storageIssue&&apiIds.every(p=>payload[p]===null))payload.forget=true;
 $('saveMode').disabled=true;
 try{
  const cfg=await localRequest('/config',JSON.stringify(payload));
  adopt(cfg);clearInputs();$('modal').close();draw();
  message('Configuración guardada.')
 }catch(e){$('configError').textContent=e.message}
 finally{$('saveMode').disabled=false}
};
function draw(){
 const {p,doc,data,pending,statuses}=state;
 const hist=edited();
 const {combined:v,conflicts,fromFile}=compare(data.sunarp,hist);
 const s=data.soat||{},d=data.dni||{},usage=s.uso;
 const broker=state.sale||{};
 if(v.asientos&&broker.seats&&v.asientos!==broker.seats)conflicts.push('asientos');
 if(v.serie&&s.serie&&s.serie!==v.serie)conflicts.push('serie');
 if(s.asientos&&((v.asientos&&v.asientos!==s.asientos)||(broker.seats&&broker.seats!==s.asientos)))conflicts.push('asientos');
 const confirmedSeats=v.asientos||broker.seats||(v.serie&&v.serie===s.serie?s.asientos:'');
 const now=s.inicio&&dateKey(s.inicio)>todayPE()?'Revisar':statusDate(s.estado,s.vence);
 const review=data.sunarp?.revisionVin;
 $('vinBox').hidden=!review;
 if(review&&$('vinBox').dataset.original!==review.original){
   $('vinBox').dataset.original=review.original;
   $('vinValue').value=review.sugerido;
   const change=[...review.original].flatMap((ch,i)=>ch===review.sugerido[i]?[]:[(i+1)+' ('+ch+' → '+review.sugerido[i]+')']);
   $('vinReason').textContent='El lector detectó una duda en la posición '+change.join(', ')+'. Compara la propuesta con el original y corrígela si hace falta.';
   $('vinError').textContent=''
 }else if(!review){
   $('vinBox').dataset.original='';$('vinValue').value='';$('vinReason').textContent='';$('vinError').textContent=''
 }
 const conflictText=conflicts.length?'Revisar '+conflicts.map(k=>nice[k]||k).join(', ')+'. Las fuentes no coinciden.':'';
 $('conflict').hidden=!conflicts.length&&now!=='Revisar';
 $('conflict').textContent=[conflictText,now==='Revisar'?'La fecha contradice el estado del SOAT. Vuelve a consultarlo.':''].join(' ');

 const busy=pending.size>0,done=!!state.amount;
 const valid=!review&&!conflicts.length&&now!=='Revisar'&&v.serie&&d.nombre;
 $('modeText').textContent=connected?'Conector activo':'Conector pendiente';
 $('mode').dataset.link=String(connected);
 $('price').textContent=state.amount||'S/ —';
 $('validity').textContent=done?(broker.inicio&&broker.fin?'Vigencia del '+broker.inicio+' al '+broker.fin:'Cotización verificada'):pending.has('broker')?'Consultando a La Positiva…':busy?'Verificando datos…':'Pendiente de cotización';
 $('verified').textContent=done?'Datos verificados':valid?'Ficha consultada':'Datos del vehículo';
 $('verified').classList.toggle('checked',done);
 $('vehicle').textContent=[[v.marca,v.modelo].filter(Boolean).join(' '),v.anio].filter(Boolean).join(' · ');
 $('fields').replaceChildren();
 for(const [k,x] of Object.entries({'Placa':p,'Contratante':d.nombre,'Chasis':v.serie,'Año':v.anio,'Asientos':confirmedSeats,'Clase':broker.clase||s.tipo,'Uso':broker.uso||s.uso,'Zona':broker.zona,'Vencimiento anterior':s.vence})){
   if(x)$('fields').append(make('dt',k),make('dd',x))
 }
 $('focus').hidden=!state.manual.size||pending.has('broker');
 $('brokerFocus').hidden=!pending.has('broker');
 $('search').hidden=busy;$('search').disabled=!session||done;$('cancel').hidden=!busy;
 for(const k of ['vinValue','confirmVin','mode','plate','dni','vehicleClass','vehicleUse','vehicleZone'])$(k).disabled=busy||done&&k.startsWith('vehicle');
 showRenewal();
 if(state.autorun&&!busy&&!review){
   state.autorun=false;
   if(valid&&(usage||$('vehicleUse').value.trim())&&connected){
     const current=state;queueMicrotask(()=>{if(current===state&&!state.pending.size&&!state.amount)launch(['broker'])})
   }else if(!conflicts.length&&now!=='Revisar'&&!$('message').textContent)message('Faltan datos para la cotización. Intenta de nuevo.',true)
 }
}
function initialize(){
 const p=plate($('plate').value),doc=dni($('dni').value);
 if(!p){message('Revisa la placa. Debe tener seis caracteres, con o sin guion.',true);$('plate').focus();return false}
 if($('dni').value.trim()&&!doc){message('El DNI debe tener ocho dígitos.',true);$('dni').focus();return false}
 if(state.p!==p){if(state.p)clearCase();state.p=p}
 if(state.doc!==doc){delete state.data.dni;delete state.statuses.dni;state.doc=doc;state.sale={};state.amount='';state.id=crypto.randomUUID()}
 $('plate').value=p.replace(/^(\d{4})([A-Z0-9][A-Z])$/,'$1-$2').replace(/^([A-Z0-9]{3})(\d{3})$/,'$1-$2');draw();return true
}

function conclude(){
 clearTimeout(timer);
 const missing=['sunarp','dni','soat'].filter(k=>!state.data[k]||k==='soat'&&!state.data.soat.uso);
 message(missing.map(k=>names[k]+': '+(state.statuses[k]?.[1]||'Faltan datos')).join(' · '),!!missing.length)
}
function settle(k,data,error,source,code){
 const s=state;s.pending.delete(k);
 const old=s.data[k];
 if(data&&old&&['sunarp','soat'].includes(k)){
   data=supplement(k,old,data);
   if(k==='sunarp'&&data.conflicto?.length)error='Las fichas difieren. Revisa los originales antes de continuar.'
 }
 const partial=k==='sunarp'&&data&&!['serie','marca','modelo','anio'].every(n=>data[n]);
 report(s.id,k,code||(error?'failure':partial?'partial':'ok'));
 s.manual.delete(k);
 if(k==='broker'){

  s.sale=data||{};s.amount=data?.amount||'';clearTimeout(timer);message(error||'',!!error)
 }else{
  if(data)s.data[k]=data;
  const missing=partial||(k==='soat'&&data&&(!data.tipo||!data.uso));
  s.statuses[k]=error?['warn',error]:missing?['partial',source+' · '+(k==='soat'?'Falta clase o uso':data?.revisionVin?'Revisar VIN':'Ficha parcial')]:['good',source+' · Consultado'];
  for(const n of ['sunarp','soat',...(s.doc?['dni']:[])])if(!s.data[n]&&!s.statuses[n])s.statuses[n]=['warn','Falta consultar'];
  if(!s.pending.size)conclude();
  else if(!s.manual.size)message('Consultando las demás fuentes…')
 }
 draw()
}

function stop(){
 state.autorun=false;
 clearTimeout(timer);controller?.abort();stopOCR();importJob++;
 for(const key of state.pending)report(state.id,key,'cancel');
 state.manual.clear();bridge({action:'cancel',id:state.id});state.id=crypto.randomUUID();
 for(const k of state.pending){
  if(k==='broker')$('message').textContent='Lectura detenida. Revisa la pestaña del portal.';
  else state.statuses[k]=['warn','Consulta detenida']
 }
 state.pending.clear();message('Se detuvo la espera. Se conservaron los resultados recibidos.');draw()
}
async function api(keys,id,signal){
 const isLive=()=>!signal.aborted&&state.id===id;
 await runApis({
  keys,plate:state.p,config,isLive,parse:provider,reason,
  update:cfg=>{config=cfg;method()},
  request:async(path,body)=>{
    const r=await fetch(path,{method:'POST',signal,body,headers:{'X-Josh':session}});
    const payload=await r.json();return {status:r.status,payload}
  },
  progress:(k,source)=>{state.statuses[k]=['wait',source+' · Consultando…'];draw()},
  settle:(k,...rest)=>{if(isLive()&&state.pending.has(k))settle(k,...rest)}
 })
}
function launch(keys,useSite=false){
 if(state.pending.size||!keys.length)return;
 if(!session){message('Recarga la página para restablecer la sesión.',true);return}
 state.id=crypto.randomUUID();state.amount='';state.sale={};
 state.web=useSite||mode==='bridge';
 const id=state.id;
 controller=new AbortController();
 const auto=[],remote=[];
 for(const k of keys){
  if(k!=='broker'){
   if(!useSite)delete state.data[k];state.statuses[k]=['wait','Consultando…']
  }
  if(mode==='api'&&!useSite&&['sunarp','soat'].includes(k)){
    state.pending.add(k);remote.push(k)
  }else if(connected&&(useSite||mode!=='manual')){
    state.pending.add(k);auto.push(k)

  }else {state.autorun=false;message('Activa el conector para continuar.',true);return}
 }
 if(auto.length)void requestTabs(id,auto);
 if(state.pending.size){
  message(keys[0]==='broker'?'Sigue en el portal de corredores.':'Consultando las fuentes seleccionadas…');
  timer=setTimeout(()=>{if(state.id===id)stop()},485000)
 }
 draw();
 if(remote.length)void api(remote,id,controller.signal)
}
function readText(k,text){
 if(k==='dni')return elDni(text,state.doc);
 if(k==='sunarp')return vehicle(text,state.p);
 if(k==='soat')return parseSoat(text,state.p);
 return brokerData(text,state.p,state.doc,state.data.dni?.nombre,state.data.sunarp?.serie)
}
window.addEventListener('message',async e=>{
 if(e.origin!==location.origin||e.source!==window||e.data?.bridge!=='josh-res')return;
 const {action,id,key,progress,error,text,img}=e.data;
 if(action==='disconnected'){connected=false;if(mode==='bridge')mode='manual';method();if(state.pending.size)stop();message('Recarga JOSH para volver a conectar el navegador.',true);return}
 if(action==='connected'){if(e.data.version!=='3.5.0'){message('Actualiza el conector a la versión 3.5.0 y recarga esta página.',true);return}connected=true;if(!explicit)mode='bridge';method();draw();return}
 if(state.id!==id||!state.pending.has(key))return;
 function notify(v){
  if(state.id!==id||!state.pending.has(key))return;
  if(key==='broker')$('message').textContent=v;
  else state.statuses[key]=['wait',v];draw()
 }
 if(progress&&e.data.manual){
   state.manual.add(key);report(id,key,'human');
   if(key==='broker')$('message').textContent=progress;
   else state.statuses[key]=['manual',progress];
   message(progress,true);draw();return
 }
 if(state.manual.delete(key)){
   const next=[...state.manual].find(k=>state.statuses[k]?.[0]==='manual');
   if(next)message(state.statuses[next][1],true);
   else message('La consulta continúa automáticamente…')
 }
 if(progress)return notify(progress);
 if(error)return settle(key,null,error,'',['empty','cancel'].includes(e.data.code)?e.data.code:'failure');
 try{
  let data;
  if(key==='sunarp'&&img?.startsWith('data:image/png;base64,')&&img.length<12000000){
    const blob=new Blob([Uint8Array.from(atob(img.split(',')[1]),s=>s.charCodeAt(0))],{type:'image/png'});
    data=await loadFile(blob,key,state.p,state.doc,notify,model)
  }else data=readText(key,text);
  if(id===state.id&&state.pending.has(key)){
    settle(key,data,'',names[key]);
    if(key==='broker'&&data.amount&&state.amount===data.amount)bridge({action:'priceAccepted',id})
  }
 }catch(err){if(id===state.id&&state.pending.has(key))settle(key,null,err.message,'','partial')}
});

function dialog(){ $('modal').showModal() }
$('close').onclick=()=>$('modal').close();
$('mode').onclick=$('configure').onclick=openMode;
$('focus').onclick=()=>{const key=[...state.manual][0];if(key)focusSource(key)};
$('confirmVin').onclick=()=>{
 const v=state.data.sunarp;
 if(!v?.revisionVin||state.pending.size)return;
 const vin=reviewedVin($('vinValue').value);
 if(!vin){$('vinError').textContent='Verifica los 17 caracteres. Las letras I, O y Q pueden confundirse con números.';$('vinValue').focus();return}
 delete v.revisionVin;v.serie=vin;state.sale={};state.amount='';
 state.statuses.sunarp=['marca','modelo','anio'].every(k=>v[k])?['good','VIN confirmado por el usuario']:['partial','VIN confirmado · Ficha parcial'];
 conclude();draw()
};

$('form').onsubmit=e=>{
 e.preventDefault();
 if(!session||state.pending.size||state.amount)return;
 if(!connected){openMode();return}
 if(!initialize())return;
 if(state.previous){
   const e=edited();
   if(!e.serie||e.asientos&&!/^[1-9]\d?$/.test(e.asientos)||e.anio&&!/^(19|20)\d{2}$/.test(e.anio)){message('Verifica chasis, año y asientos.',true);return}
  }
  state.autorun=true;launch(['sunarp','soat','dni'])
};
$('reset').onclick=()=>{stop();$('form').reset();clearCase();$('plate').focus()};
$('cancel').onclick=stop;
$('plate').oninput=()=>{if(state.p)clearCase();else message('')};
$('dni').oninput=()=>{if(state.p&&!state.previous)clearCase()};
$('exit').onclick=async()=>{
 stop();stopOCR();clearTimeout(toastTime);clearInputs();archive=[];index=null;
 try{await fetch('/exit',{method:'POST',headers:{'X-Josh':session},body:''})}catch{}
 document.body.replaceChildren(make('main','JOSH se cerró. Puedes cerrar esta pestaña.'))
};
$('dni').addEventListener('blur',()=>{if(dni($('dni').value))$('dni').classList.add('private')});
$('dni').addEventListener('focus',()=>$('dni').classList.remove('private'));
import {renewalIndex,expired} from './core.mjs';
let records=new Map();
const edits={marca:'Marca',modelo:'Modelo',anio:'Año',asientos:'Asientos',serie:'Chasis'};
function currentRenewal(){
 const row=expired(records,plate($('plate').value));
 const end=dateKey(state.data.soat?.vence||'');
 return !state.amount&&!state.pending.size&&(!end||end<todayPE())&&norm(state.data.soat?.estado||'')!=='VIGENTE'?row:null
}
function showRenewal(){
 const r=currentRenewal();
 $('renew').hidden=!r||!!state.previous;
 if(r)$('renew').textContent='Precargar emisión vencida · '+r.fin.split('-').reverse().join('/');
 $('past').hidden=!state.previous;
 for(const el of $('past').querySelectorAll('input'))el.disabled=!!state.pending.size||!!state.amount
}
function edited(){
 if(!state.previous)return {};
 return Object.fromEntries(Object.keys(edits).map(k=>[k,$('old'+k).value.trim().toUpperCase()]))
}
function historyDb(write){
 return new Promise((resolve,reject)=>{
  const op=indexedDB.open('josh-renovaciones',1);
  op.onupgradeneeded=()=>op.result.createObjectStore('base');
  op.onerror=()=>reject(op.error);
  op.onsuccess=()=>{
   const db=op.result,t=db.transaction('base',write===undefined?'readonly':'readwrite'),s=t.objectStore('base');
   const req=write===undefined?s.get('rows'):write===null?s.delete('rows'):s.put(write,'rows');
   t.oncomplete=()=>{db.close();resolve(req.result)};
   t.onabort=()=>{db.close();reject(t.error)}
  }
 })
}
async function setArchive(rows,persist){
 const next=rows==null?new Map():renewalIndex(rows);
 if(persist)await historyDb(rows);
 records=next;
 $('baseStatus').textContent=records.size?records.size+' placas en este navegador':'Sin base local';
 if(persist){$('form').reset();clearCase()}
 showRenewal()
}
function configureRenewals(){
 for(const [k,label] of Object.entries(edits)){
  const l=make('label',label),input=make('input');input.id='old'+k;input.maxLength=80;l.append(input);$('pastFields').append(l)
 }
 $('plate').addEventListener('input',showRenewal);
 $('renew').onclick=()=>{
  const r=currentRenewal();if(!r)return;
  clearCase();state.previous=r;state.p=r.placa;
  $('previous').textContent=r.nombre+' · Póliza '+r.poliza+' · '+r.inicio+' — '+r.fin;
  for(const k of Object.keys(edits))$('old'+k).value=r[k];
  $('vehicleClass').value=r.clase;$('vehicleUse').value=r.uso;
  if(r.dni&&!$('dni').value)$('dni').value=r.dni;
  $('details').open=true;showRenewal();message('Revisa los datos anteriores y confirma el DNI del contratante.')
 };
 $('baseFile').onchange=async e=>{
  try{const file=e.target.files[0];if(file)await setArchive(JSON.parse(await file.text()),true)}
  catch{$('baseStatus').textContent='Archivo inválido o sin espacio. Se conserva la base anterior.'}
  e.target.value=''
 };
 $('removeBase').onclick=async()=>{try{await setArchive(null,true)}catch{$('baseStatus').textContent='Error al borrar la base'}};
 historyDb().then(rows=>setArchive(rows,false)).catch(()=>{$('baseStatus').textContent='Almacenamiento local no disponible'})
}


clearCase();configureRenewals();method();bridge({action:'hello'});$('plate').focus();
try{
 const [secret,modelData]=await Promise.all([fetch('/session',{headers:{'X-Josh':'app'}}).then(async r=>{const t=await r.text();if(!r.ok||!(/^[a-f0-9]{32}$/.test(t)))throw Error('Sesión no disponible');return t}),fetch('/modelo.json').then(r=>r.json())]);
 session=secret;model=modelData;
 const cfg=await localRequest('/config');
 if(cfg.llami&&cfg.json)adopt(cfg);
 draw()
}catch{message('No se pudo iniciar la sesión. Recarga esta página.',true)}
