import {vendors,runApis,summary,balance,fallbackActive} from './providers.mjs';
import {plate,dni,parseSoat,vehicle,elDni,norm,brokerData,excelHTML,copyRows,provider,compare,training,historyFor,classify,statusDate,dateKey,todayPE,supplement} from './core.mjs';
import {stopOCR,loadFile} from './documents.mjs';
import {reviewedVin} from './core.mjs';
const $=id=>document.getElementById(id),q=sel=>document.querySelector(sel),all=sel=>[...document.querySelectorAll(sel)];
const names={sunarp:'SUNARP',soat:'La Positiva',dni:'ElDNI',broker:'Corredores'};
const urls={sunarp:'https://consultavehicular.sunarp.gob.pe/consulta-vehicular/inicio',soat:'https://comprar.lapositiva.com.pe/consulta_soat/',dni:'https://eldni.com/pe/buscar-datos-por-dni',broker:'https://web.lapositiva.com.pe/ColocacionSeguros/IndividualSoatSales'};
const desc={sunarp:'Ficha del vehículo',soat:'Vigencia del SOAT',dni:'Nombres y apellidos'};
const nice={marca:'marca',modelo:'modelo',serie:'serie',anio:'año',asientos:'asientos',sede:'sede',situacion:'estado'};
let session,model,index,archive=[],trainingNow=false,indexStop=false,connected=false,mode='manual',explicit=false;
let state,timer,toastTime,importKey,importJob=0,rowsToCopy=[],controller;
const bridge=d=>window.postMessage({bridge:'josh-req',...d},location.origin);
const message=(text,warn=false)=>{$('message').textContent=text;$('message').className=warn?'issue':''};
const toast=t=>{
 const el=$('toast');if(!el)return;
 clearTimeout(toastTime);el.hidden=false;el.textContent=t;toastTime=setTimeout(()=>el.hidden=true,2700)
};
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
async function copy(value){
 if(!value)return false;
 try{await navigator.clipboard.writeText(String(value));toast('Copiado');return true}
 catch{toast('El navegador no permitió copiar. Selecciona el texto.');return false}
}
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
   const v=compare(state.data.sunarp,historyFor(index,state.p)).combined;
   try{plan=await localRequest('/positiva',JSON.stringify({placa:state.p}));plan.fields={serie:v.serie,marca:v.marca,modelo:v.modelo,anio:v.anio,asientos:v.asientos||(state.data.soat?.serie===v.serie?state.data.soat.asientos:null),clase:$('vehicleClass').value.trim(),uso:$('vehicleUse').value.trim(),zona:$('vehicleZone').value.trim()}}
   catch{if(id===state.id)settle('broker',null,'Revisa placa, serie, DNI y versión del servidor de JOSH.');return}
   if(id!==state.id||!state.pending.has('broker'))return
 }
 if(auto.length)bridge({plan,caseId:state.caseId,action:'start',id,keys:auto,placa:state.p,dni:auto.includes('dni')||auto.includes('broker')?state.doc:''})
}
function focusSource(key){bridge({action:'focus',key,id:state.id})}
const sourceLabels={...names,'api-soat':'JSON.pe · SOAT','api-placa':'JSON.pe · Placa','llami-placa':'LlamiAPI · Placa','llami-soat':'LlamiAPI · SOAT'};
const eventLabels={sin_saldo:'Sin saldo',inicio:'Inicio',completa:'Completa',sin_resultado:'Sin datos',revisar:'Revisar ficha',fallo:'Fallo',detenida:'Detenida',credencial:'Verificar token',caducada:'Caducada',limite:'Límite de API',intervencion:'Acción manual',lista:'Disponible',en_curso:'En curso',pausa:'Pausa',intervalo:'Espera'};
let diagnostic='';
function track(parent,label,status,extra,highlight){
 const d=make('div',null,highlight?'track pause':'track');
 d.append(make('strong',label),make('span',extra),make('b',eventLabels[status]||'Pendiente'));parent.append(d)
}
async function refresh(){
 $('refreshActivity').disabled=true;
 $('jsonEvents').disabled=true;
 diagnostic='';$('jsonEvents').textContent='Copiar registro JSON';
 $('channels').replaceChildren();$('events').replaceChildren();
 try{
  await reports;
  const data=await localRequest('/activity');
  for(const v of data.sources){
   const waiting=['pausa','intervalo'].includes(v.state);
   track($('channels'),sourceLabels[v.source],v.state,waiting?v.retry+' s':'',waiting||v.state==='intervencion')
  }
  for(const e of [...data.events].reverse()){
   const time=new Date(e.ts*1000).toLocaleTimeString('es-PE',{timeZone:'America/Lima',hour12:false});
   track($('events'),sourceLabels[e.source],e.event,time+' · '+e.ms+' ms',['fallo','limite','credencial','sin_saldo'].includes(e.event))
  }
  if(!data.events.length)$('events').append(make('p','Aún no se han iniciado consultas.'));
  diagnostic=JSON.stringify(data,null,2);$('jsonEvents').disabled=false
 }catch{$('events').append(make('p','No se pudo leer la actividad. Recarga esta página.'))}
 finally{$('refreshActivity').disabled=false}
}
$('activity').onclick=()=>{dialog('Actividad de la sesión','monitor');refresh()};
$('refreshActivity').onclick=refresh;
$('jsonEvents').onclick=async()=>{if(await copy(diagnostic))$('jsonEvents').textContent='Registro copiado'};
$('brokerFocus').onclick=()=>focusSource('broker');
window.addEventListener('pagehide',()=>{if(state?.pending.size)stop()});
function fieldList(element,rows){
 element.replaceChildren();
 for(const [label,value,placeholder] of rows){
  const item=make('div'),dd=make('dd');
  item.append(make('dt',label),dd);
  if(value){
   const b=make('button',value,'copy');b.title='Copiar '+label.toLowerCase();b.setAttribute('aria-label',b.title+' · '+value);
   b.onclick=()=>copy(value);
   b.insertAdjacentHTML('beforeend','<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v13h1"/></svg>');
   dd.append(b)
  }else{dd.className='missing';dd.textContent=placeholder||'—'}
  element.append(item)
 }
}
function clearCase(){
 if(state)bridge({action:'cancel',id:state.id});
 clearTimeout(timer);controller?.abort();
 for(const k of ['vehicleClass','vehicleUse','vehicleZone'])$(k).value='';
 state={p:'',caseId:crypto.randomUUID(),id:crypto.randomUUID(),doc:'',data:{},statuses:{},manual:new Set(),pending:new Set(),amount:''};
 message('');$('brokerStatus').textContent='Para cotizar, verifica primero el DNI y los datos del vehículo.';
 $('stamp').textContent='Sesión web · Sin emisión de pólizas';$('more').open=false;$('salePanel').open=false;draw()
}
let config={revision:0,primary:'llami',fallback:true,active:null,mode:'auto',llami:{},json:{}};
const dropKeys=new Set();
function method(){
 $('modeText').textContent=mode==='bridge'?'Conector activo':mode==='api'?(vendors[config.active]||'Sin saldo'):'Modo asistido';
 $('mode').dataset.mode=mode;
 $('searchName').textContent=mode==='api'?'Buscar con API':mode==='bridge'?'Buscar':connected?'Preparar sin web':'Preparar ficha';
 $('lookupWeb').textContent=mode==='manual'?'Buscar en web':'Buscar en las tres webs';
 $('webBar').dataset.prefer=mode==='manual'&&connected?'web':'normal';
 $('webBar').hidden=!connected;
 $('lookupWeb').hidden=!connected||mode==='bridge';
 $('setup').hidden=connected||mode!=='manual';
 $('providerLine').hidden=mode!=='api';
 $('apiStatus').textContent=mode==='api'?summary(config):'';
 $('providerLine').dataset.warning=String(fallbackActive(config)||!config.active);
 $('bridgeState').textContent=connected?'Conector activo':'Conector pendiente';
 $('linkLight').dataset.link=String(connected);
 $('bridgeHelp').textContent=connected?'La Positiva y ElDNI se consultan automáticamente. En SUNARP, pulsa «Realizar búsqueda».':'Para buscar el DNI en ElDNI, activa el conector o importa la fila manualmente.';
 q('input[value="bridge"]').disabled=!connected
}
function adopt(cfg){
 config=cfg;
 explicit=cfg.mode==='api'||cfg.mode==='manual';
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
 $('methodInfo').textContent=selected==='bridge'?'JOSH consulta La Positiva y ElDNI automáticamente. En SUNARP completa la verificación si aparece y pulsa «Realizar búsqueda». No se usan créditos de API.':'Abre las páginas desde Fuentes e importa los resultados. No se consumen créditos de las API.';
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
 q('input[value="'+mode+'"]').checked=true;
 $('primaryApi').value=config.primary;
 $('fallback').checked=config.fallback||!apiIds.every(p=>config[p].ready);
 $('remember').checked=!!config.remember;
 $('resetBalance').checked=false;
 $('how').open=!connected&&mode==='manual';
 for(const p of apiIds)$(p+'Key').value='';
 $('configError').textContent=config.storageIssue?'No se pudo leer la configuración de Windows. Comprueba las claves antes de guardarlas.':'';
 preview();dialog('Configuración de consultas','settings')
}
$('forgetAll').onclick=()=>{
 for(const p of apiIds){dropKeys.add(p);$(p+'Key').value=''}
 $('remember').checked=false;
 q('input[value="'+(connected?'bridge':'manual')+'"]').checked=true;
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
 const hist=historyFor(index,p);
 const {combined:v,conflicts,fromFile}=compare(data.sunarp,hist);
 const s=data.soat||{},d=data.dni||{},estimate=classify(model,v,index);
 const broker=state.sale||{};
 if(v.asientos&&broker.seats&&v.asientos!==broker.seats)conflicts.push('asientos');
 if(v.serie&&s.serie&&s.serie!==v.serie)conflicts.push('serie');
 if(s.asientos&&((v.asientos&&v.asientos!==s.asientos)||(broker.seats&&broker.seats!==s.asientos)))conflicts.push('asientos');
 const confirmedSeats=v.asientos||broker.seats||(v.serie&&v.serie===s.serie?s.asientos:'');
 const now=s.inicio&&dateKey(s.inicio)>todayPE()?'Revisar':statusDate(s.estado,s.vence);
 const matched=hist.serie&&hist.serie===v.serie&&!conflicts.length;
 $('casePlate').textContent=p||'PLACA PENDIENTE';
 $('carName').textContent=[v.marca,v.modelo].filter(Boolean).join(' ')||(p?'Datos por confirmar':'Datos del vehículo');
 $('carDetail').textContent=[v.anio,v.color,v.situacion].filter(Boolean).join(' · ')||(p?'Revisa las fuentes de consulta':'Marca, modelo y año');
 const moto=/MOTO/.test(s.tipo||'');$('auto').toggleAttribute('hidden',moto);$('moto').toggleAttribute('hidden',!moto);
 const carRows=[['Placa',p],['Tipo de placa',p?'NACIONAL':''],['N.º de chasis / serie',v.serie],['Clase según SOAT',s.tipo],['Marca',v.marca],['Modelo',v.modelo],['Año',v.anio],['N.º de asientos',confirmedSeats,p?'Por confirmar':'—'],['Uso según SOAT',s.uso],['Zona de circulación',broker.zona,p?'Confirmar con cliente':'—']];
 const personRows=[['Tipo de documento',doc?'DNI':''],['N.º de documento',doc],['Nombres',d.nombres],['Primer apellido',d.paterno],['Segundo apellido',d.materno],['Nombre completo',d.nombre]];
 const saleRows=[['Clase en cotización',broker.clase],['Uso en cotización',broker.uso],['Modelo y versión específica',broker.version,'Opcional'],['Nacionalidad','','Revisar en el portal'],['RUC para factura','','Opcional'],['Celular',broker.phone,'Confirmar con cliente'],['Correo electrónico',broker.email,'Confirmar con cliente'],['Inicio de vigencia',broker.inicio,'Elegir en el portal'],['Fin de vigencia',broker.fin,'Ver en el portal'],['Responsable de pago',broker.responsable,'Confirmar con cliente'],['Forma de pago',broker.forma,'Elegir en el portal'],['Envío del enlace',broker.envio,'Según pago elegido'],['Número de envío','','Confirmar con cliente'],['Renovación automática','','Confirmar con cliente'],['Precio a pagar',state.amount,'Falta cotizar']];
 const extraRows=[['Color',v.color],['Estado registral',v.situacion],['Categoría',v.categoria],['Carrocería',v.carroceria],['Sede registral',v.sede]];
 fieldList($('extra'),extraRows.filter(([,value])=>value));
 rowsToCopy=[...carRows,...personRows,['Estado del SOAT',s.vence?now:''],['Vencimiento del SOAT',s.vence],...saleRows,...extraRows];
 fieldList($('fields'),carRows);fieldList($('person'),personRows);fieldList($('sale'),saleRows);
 $('customerCaption').textContent=d.nombre?'Contrasta el nombre con el DNI original. El contratante puede ser distinto del propietario.':doc?'Pendiente de verificación con ElDNI.':'Puedes consultar el vehículo sin datos personales.';
 const waiting=state.manual.has('soat')&&pending.has('soat');
 $('state').textContent=waiting?'Revisa La Positiva':pending.has('soat')?'Consultando…':s.vence?now:p?'Sin verificar':'Sin consultar';
 $('state').dataset.status=waiting?'Revisar':pending.has('soat')?'En curso':now;
 $('openSoat').hidden=!waiting;
 const sunarpStep=pending.has('sunarp')&&state.manual.has('sunarp')&&/Realizar búsqueda/.test(statuses.sunarp?.[1]||'');
 $('sunarpStep').hidden=!sunarpStep;
 $('message').hidden=sunarpStep&&$('message').textContent===statuses.sunarp?.[1];
 $('vinMatched').hidden=!v.vinContrastado||!v.serie||!!conflicts.length;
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
 fieldList($('summaryValues'),[['Vencimiento',s.vence],['Clase registrada',s.tipo],['Uso registrado',s.uso],...(s.compania?[['Compañía',s.compania]]:[]),...(s.asientos?[['Asientos según SOAT',s.asientos]]:[])]);
 if(s.asientos&&!confirmedSeats)$('summaryValues').append(make('p','Confirma los asientos con la tarjeta vehicular.'));
 $('price').textContent=state.amount||'';
 const conflictText=conflicts.length?'Revisar '+conflicts.map(k=>nice[k]||k).join(', ')+'. Las fuentes no coinciden.':'';
 $('conflict').hidden=!conflicts.length&&now!=='Revisar';
 $('conflict').textContent=[conflictText,now==='Revisar'?'La fecha contradice el estado del SOAT. Vuelve a consultarlo.':''].join(' ');
 const ev=$('evidence');ev.replaceChildren();
 if(fromFile.length)ev.append(make('p','Del PDF de la misma serie se recuperó '+fromFile.map(k=>nice[k]).join(', ')+'.'));
 if(hist.serie)ev.append(make('p','Último certificado local · '+[hist.fecha,hist.marca,hist.modelo,hist.clase,hist.uso].join(' · ')+(matched?' · Serie coincidente':' · Pendiente de contrastar')));
 if(estimate.n){
  const counts=arr=>arr.map(([name,n])=>name+' ('+n+')').join(' · ');
  ev.append(make('b',(estimate.local?'Historial local':'Modelo incluido')+' · '+estimate.n+' coincidencia(s) de marca y modelo'),make('p',counts(estimate.classes)),make('p',counts(estimate.uses)));
  if(!conflicts.length&&estimate.suggestion)ev.append(make('p','Clase sugerida · '+estimate.suggestion));
  if(!conflicts.length&&estimate.use)ev.append(make('p','Uso histórico · '+estimate.use+'. Confirma el uso actual.'));
  if(!estimate.suggestion)ev.append(make('p','Sin consenso suficiente para elegir una clase específica.'))
 }else ev.append(make('p','No hay antecedentes exactos suficientes para este modelo.'));
 if(broker.uso&&s.uso&&broker.uso!==s.uso)ev.append(make('p','El uso cotizado difiere del SOAT previo. Verifica el uso actual.'));
 if(v.sede)ev.append(make('p','Sede registral · '+v.sede+'. No determina la zona de circulación.'));
 $('more').querySelector('summary').textContent=estimate.n?'Antecedentes · '+estimate.n+' coincidencia(s)':'Ver antecedentes y sugerencias';
 const busy=pending.size>0;
 $('confirmVin').disabled=busy;
 $('vinValue').disabled=busy;
 $('modeText').textContent=busy&&state.web?'Consulta web':mode==='bridge'?'Conector activo':mode==='api'?(vendors[config.active]||'Sin saldo'):'Modo asistido';
 $('mode').dataset.mode=busy&&state.web?'bridge':mode;
 $('rows').replaceChildren();
 for(const k of ['sunarp','soat','dni']){
  const [status,txt]=statuses[k]||['',k==='dni'&&p&&!doc?'DNI omitido':desc[k]];
  const label=k==='dni'?names[k]:k==='sunarp'?'Vehículo':'SOAT';
  const row=make('div',null,'source '+status),info=make('div'),title=make('strong',label);
  title.prepend(make('i'));info.append(title,make('p',txt));row.append(info);
  const tools=make('div',null,'buttons');
  if(p&&(k!=='dni'||doc)&&!busy){
   if(status!=='good'){
    const open=make('button','Abrir');open.onclick=()=>openSource(k);
    tools.append(open)
   }
   if(status!=='good'&&connected){
     const retryWeb=make('button',k==='soat'?'Reintentar SOAT':'Buscar en web','text quickWeb');retryWeb.onclick=()=>launch([k],true);tools.prepend(retryWeb)
   }
   const imp=make('button',status==='good'?'Revisar':'Importar','text');imp.onclick=()=>status==='good'?openSource(k):openImport(k);
   tools.append(imp)
  }else if(status==='manual'){
   const b=make('button',k==='sunarp'&&sunarpStep?'Abrir':'Ver pestaña');b.onclick=()=>focusSource(k);tools.append(b)
  }else if(status==='wait')tools.append(make('small','En curso'));
  row.append(tools);$('rows').append(row)
 }
 $('useWeb').hidden=mode!=='api'||!connected||busy||!p||!webMissing().length;
 $('configNav').disabled=$('editApis').disabled=$('configure').disabled=busy||!session;
 $('retry').hidden=busy||!p||!retryKeys().length;
 for(const k of ['vehicleClass','vehicleUse','vehicleZone'])$(k).disabled=busy||!!state.amount||!p;
 $('quote').disabled=busy||!!review||!d.nombre||!v.serie||!!conflicts.length||now==='Revisar'||!!state.amount;
 $('readQuote').hidden=!d.nombre||busy||!!conflicts.length||!v.serie||now==='Revisar';
 $('brokerFocus').hidden=!state.pending.has('broker');
 $('search').disabled=!session;
 $('lookupWeb').disabled=busy||!session;
 $('search').hidden=busy;$('cancel').hidden=!busy;
 for(const k of ['plate','dni','mode','toArchive'])$(k).disabled=busy;
 for(const k of ['copyAll','excel','headers'])$(k).disabled=!p||!Object.keys(data).length||!!conflicts.length||!!review||now==='Revisar'||busy;
 $('importBtn').disabled=busy;$('importID').disabled=busy;
}
function initialize(){
 const p=plate($('plate').value),doc=dni($('dni').value);
 if(!p){message('Revisa la placa. Debe tener seis caracteres, con o sin guion.',true);$('plate').focus();return false}
 if($('dni').value.trim()&&!doc){message('El DNI debe tener ocho dígitos.',true);$('dni').focus();return false}
 if(state.p!==p){clearCase();state.p=p}
 if(state.doc!==doc){delete state.data.dni;delete state.statuses.dni;state.doc=doc;state.sale={};state.amount='';state.id=crypto.randomUUID()}
 $('plate').value=p;draw();return true
}
function openSource(k){
 const value=k==='dni'?state.doc:state.p;
 if(value&&k!=='broker')copy(value);
 window.open(urls[k],'_blank','noopener,noreferrer')
}
function retryKeys(){
 return Object.keys(state.statuses).filter(k=>state.statuses[k][0]==='warn'&&mode!=='manual'&&
 (mode!=='api'||(k==='dni'?connected:!!config.active)))
}
function webMissing(){
 return ['sunarp','soat'].filter(k=>['partial','warn'].includes(state.statuses[k]?.[0]) || (k==='soat'&&state.data.soat&&(!state.data.soat.tipo||!state.data.soat.uso)))
}
function conclude(){
 clearTimeout(timer);
 if(!state.p)return;
 const issues=Object.entries(state.statuses).filter(([,v])=>['warn','partial'].includes(v[0])).map(([k])=>mode==='api'&&k!=='dni'?(k==='sunarp'?'Ficha vehicular':'Vigencia SOAT'):names[k]);
 $('stamp').textContent='Última revisión · '+new Date().toLocaleString('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'});
 const next=mode==='api'&&connected&&webMissing().length?'Pulsa «Completar por web» para consultar los datos pendientes.':'Reintenta o importa el resultado.';
 if(state.data.sunarp?.revisionVin){message('Revisa el VIN en la ficha vehicular antes de copiar o cotizar.',true);return}
 if(state.data.sunarp?.conflicto?.length){message('Hay datos contradictorios en la ficha. Revisa las fuentes antes de continuar.',true);return}
 message(issues.length?'Pendiente de revisar · '+issues.join(', ')+'. '+next:'Datos recibidos. Pulsa un valor para copiarlo.',issues.length>0)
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
  s.sale=data||{};s.amount=data?.amount||'';if(s.amount)$('salePanel').open=true;$('brokerStatus').textContent=error||'Importe verificado en JOSH. No se registró la venta.';
  clearTimeout(timer);message('')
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
 clearTimeout(timer);controller?.abort();stopOCR();importJob++;
 for(const key of state.pending)report(state.id,key,'cancel');
 state.manual.clear();bridge({action:'cancel',id:state.id});state.id=crypto.randomUUID();
 for(const k of state.pending){
  if(k==='broker')$('brokerStatus').textContent='Lectura detenida. Revisa la pestaña del portal.';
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
 if(!session){message('El servicio local no está listo. Vuelve a abrir JOSH.',true);return}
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
  }else if(k==='broker')openSource(k);
  else state.statuses[k]=['warn','Abrir e importar resultado']
 }
 if(auto.length)void requestTabs(id,auto);
 if(state.pending.size){
  message(keys[0]==='broker'?'Sigue en el portal de corredores.':'Consultando las fuentes seleccionadas…');
  timer=setTimeout(()=>{if(state.id===id)stop()},485000)
 }else if(keys[0]!=='broker'){
   message(mode==='api'?'Activa el conector para ElDNI o importa la fila del contratante.':'En modo asistido, abre cada fuente e importa el resultado. Para la búsqueda automática, activa el conector.',true);
   if(!explicit&&!connected)openMode()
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
 if(action==='connected'){if(e.data.version!=='3.4.0'){message('Actualiza el conector a la versión 3.4.0 y recarga esta página.',true);return}connected=true;if(!explicit)mode='bridge';method();draw();return}
 if(state.id!==id||!state.pending.has(key))return;
 function notify(v){
  if(state.id!==id||!state.pending.has(key))return;
  if(key==='broker')$('brokerStatus').textContent=v;
  else state.statuses[key]=['wait',v];draw()
 }
 if(progress&&e.data.manual){
   state.manual.add(key);report(id,key,'human');
   if(key==='broker')$('brokerStatus').textContent=progress;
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
function dialog(title,part){
 for(const n of ['settings','import','about','monitor'])$(n).hidden=n!==part;
 $('modalTitle').textContent=title;$('modal').showModal()
}
function openImport(k){
 if(!initialize())return;
 if(k==='dni'&&!state.doc){message('Escribe el DNI a verificar.',true);return}
 importKey=k;$('doc').value='';$('paste').value='';$('feedback').textContent='';$('apply').disabled=false;
 $('attachments').hidden=k==='broker';
 $('instructions').textContent=({dni:'Pega la fila de ElDNI con el DNI, los nombres y ambos apellidos.',sunarp:'Usa la ficha completa de SUNARP o el resultado copiado. Se comprobará la placa.',soat:'Copia la ficha de La Positiva desde la placa hasta la fecha de vencimiento.',broker:'Pega el texto de la pantalla Venta. Se verifican placa, DNI, nombre y precio.'})[k];
 dialog('Importar · '+names[k],'import');$('paste').focus()
}
function applyData(k,data){
 if(k!=='broker'){state.amount='';state.sale={};$('brokerStatus').textContent='Comprueba los datos antes de cotizar.'}
 settle(k,data,'','Importado');$('modal').close()
}
async function handleFile(file){
 if(!file||importKey==='broker')return;
 const seq=++importJob,k=importKey;$('apply').disabled=true;$('feedback').textContent='Procesando en este equipo…';
 try{
  const d=await loadFile(file,k,state.p,state.doc,t=>{if(seq===importJob)$('feedback').textContent=t},model);
  if(seq===importJob)applyData(k,d)
 }catch(e){if(seq===importJob)$('feedback').textContent=e.message}
 finally{if(seq===importJob)$('apply').disabled=false}
}
$('modal').onclose=()=>{importJob++;$('paste').value='';$('doc').value='';clearInputs()};
$('modal').onpaste=e=>{
 if($('import').hidden)return;
 const f=e.clipboardData.files[0];
 if(f){e.preventDefault();handleFile(f)}
};
$('doc').onchange=e=>handleFile(e.target.files[0]);
$('drop').ondragover=e=>e.preventDefault();$('drop').ondrop=e=>{e.preventDefault();handleFile(e.dataTransfer.files[0])};
$('apply').onclick=()=>{try{applyData(importKey,readText(importKey,$('paste').value))}catch(e){$('feedback').textContent=e.message}};
$('close').onclick=()=>$('modal').close();
$('configNav').onclick=$('editApis').onclick=$('mode').onclick=$('configure').onclick=openMode;
$('lookupWeb').onclick=()=>{
 if(connected&&!state.pending.size&&initialize())launch(['sunarp','soat',...(state.doc?['dni']:[])],true)
};
$('useWeb').onclick=()=>launch(webMissing(),true);
$('toSunarp').onclick=()=>{if(state.manual.has('sunarp'))focusSource('sunarp')};
$('openSoat').onclick=()=>{if(state.manual.has('soat'))focusSource('soat')};
$('confirmVin').onclick=()=>{
 const v=state.data.sunarp;
 if(!v?.revisionVin||state.pending.size)return;
 const vin=reviewedVin($('vinValue').value);
 if(!vin){$('vinError').textContent='Verifica los 17 caracteres. Las letras I, O y Q pueden confundirse con números.';$('vinValue').focus();return}
 delete v.revisionVin;v.serie=vin;state.sale={};state.amount='';
 state.statuses.sunarp=['marca','modelo','anio'].every(k=>v[k])?['good','VIN confirmado por el usuario']:['partial','VIN confirmado · Ficha parcial'];
 conclude();draw()
};
$('help').onclick=()=>dialog('Ayuda y privacidad','about');
$('form').onsubmit=e=>{
 e.preventDefault();if(!initialize())return;
 if(state.doc&&!state.data.dni&&(state.data.sunarp||state.data.soat)){
   const missing=mode==='bridge'?['sunarp','soat'].filter(k=>!state.data[k]):[];
   launch([...missing,'dni'])
 }else launch(['sunarp','soat',...(state.doc?['dni']:[])])
};
$('retry').onclick=()=>launch(retryKeys());
$('reset').onclick=()=>{stop();$('form').reset();clearCase();$('plate').focus()};
$('cancel').onclick=stop;
$('plate').oninput=()=>{if(state.p)clearCase();else message('')};
$('dni').oninput=()=>{delete state.data.dni;delete state.statuses.dni;state.doc='';state.sale={};state.amount='';$('brokerStatus').textContent='Verifica el DNI antes de cotizar.';message('');draw()};
$('headers').onclick=()=>copy(copyRows(rowsToCopy,'headers'));
$('copyAll').onclick=()=>copy(copyRows(rowsToCopy));$('excel').onclick=async()=>{
 const text=copyRows(rowsToCopy,'excel');
 if(typeof ClipboardItem==='function'&&navigator.clipboard?.write){
  const asBlob=(content,type)=>new Blob([content],{type});
  try{
   await navigator.clipboard.write([new ClipboardItem({'text/plain':asBlob(text,'text/plain'),'text/html':asBlob(excelHTML(rowsToCopy),'text/html')})]);
   toast('Fila copiada para Excel');return
  }catch{}
 }
 return copy(text)
};
$('importBtn').onclick=()=>openImport('sunarp');$('importID').onclick=()=>openImport('dni');
$('readQuote').onclick=()=>openImport('broker');
$('quote').onclick=()=>{
 if($('quote').disabled)return;
 $('brokerStatus').textContent='La Positiva · Verificando vehículo y contratante. El proceso termina al leer el precio.';
 launch(['broker'])
};
function tab(history){
 $('caseView').hidden=history;$('archiveView').hidden=!history;
 $('toCase').classList.toggle('here',!history);$('toArchive').classList.toggle('here',history)
}
$('toArchive').onclick=()=>tab(true);$('back').onclick=$('toCase').onclick=()=>tab(false);
$('files').onclick=()=>$('fileSelector').click();$('folder').onclick=()=>$('folderSelector').click();
$('stopIndex').onclick=()=>{indexStop=true;stopOCR()};
function showStats(n,skipped){
 $('stats').replaceChildren();
 for(const [label,value] of [['Archivos del lote',n],['Certificados en sesión',archive.length],['Vehículos para sugerir',index.vehicles],['Series con cambios',index.changes],['Omitidos en el lote',skipped]]){
   let div=make('div',label);div.prepend(make('b',value));$('stats').append(div)
 }
 draw()
}
$('clearHistory').onclick=()=>{archive=[];index=training([]);showStats(0,0);$('indexStatus').textContent='Se vació el historial de esta sesión.'};
async function loadArchive(e){
 if(trainingNow)return;
 const fs=Array.from(e.target.files).filter(f=>/\.(png|jpeg|jpg|webp|pdf)$/i.test(f.name));
 e.target.value='';if(!fs.length){$('indexStatus').textContent='No se encontraron PDF o imágenes compatibles.';return}
 trainingNow=true;indexStop=false;
 for(let k of ['files','folder','clearHistory','back','toCase'])$(k).disabled=true;
 $('stopIndex').hidden=false;$('progress').hidden=false;$('progress').max=fs.length;
 let read=0,skipped=0;
 try{
  for(const f of fs){
   if(indexStop)break;
   $('indexStatus').textContent='Leyendo '+(read+1)+' de '+fs.length+' documentos…';
   try{const row=await loadFile(f,'archive');if(row)archive.push(row);else skipped++}catch{skipped++}
   $('progress').value=++read
  }
  index=training(archive);showStats(read,skipped);
  $('indexStatus').textContent=(indexStop?'Análisis detenido. ':'Análisis completado. ')+index.vehicles+' vehículos únicos para sugerencias.'
 }finally{
  for(let k of ['files','folder','clearHistory','back','toCase'])$(k).disabled=false;
  $('stopIndex').hidden=true;$('progress').hidden=true;trainingNow=false;stopOCR()
 }
}
$('fileSelector').onchange=$('folderSelector').onchange=loadArchive;
$('exit').onclick=async()=>{
 stop();stopOCR();clearTimeout(toastTime);clearInputs();archive=[];index=null;
 try{await fetch('/exit',{method:'POST',headers:{'X-Josh':session},body:''})}catch{}
 document.body.replaceChildren(make('main','JOSH se cerró. Puedes cerrar esta pestaña.'))
};
clearCase();method();bridge({action:'hello'});$('plate').focus();
try{
 const [secret,modelData]=await Promise.all([fetch('/session',{headers:{'X-Josh':'app'}}).then(async r=>{const t=await r.text();if(!r.ok||!(/^[a-f0-9]{32}$/.test(t)))throw Error('Sesión no disponible');return t}),fetch('/modelo.json').then(r=>r.json())]);
 session=secret;model=modelData;
 const cfg=await localRequest('/config');
 if(cfg.llami&&cfg.json)adopt(cfg);
 draw()
}catch{message('No se pudo iniciar la sesión. Recarga esta página.',true)}
