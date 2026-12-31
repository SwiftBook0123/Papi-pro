// Deterministic validation and classification. The same functions run in the UI and tests.
export const norm=v=>String(v??'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
export const clean=v=>norm(v).replace(/[^A-Z0-9]/g,'');
export function plate(raw){
 const p=norm(raw);
 if(!/^[A-Z0-9]{2,4}[- ]?[A-Z0-9]{2,4}$/.test(p)||clean(p).length!==6||!/\d/.test(p))return '';
 return clean(p)
}
export const dni=v=>/^\d{8}$/.test(String(v??'').trim())?String(v).trim():'';
const vin=v=>/^(?=.*[0-9])[A-Z0-9 -]{10,25}$/.test(v)&&clean(v).length>=10&&clean(v).length<=19?clean(v):'';
const year=v=>/^(19|20)\d\d$/.test(v)&&Number(v)<=new Date().getFullYear()+2?v:'';
const words=v=>/^[A-Z0-9][A-Z0-9.() /<+>-]{0,48}$/.test(v)&&/[A-Z]/.test(v)?v:'';
export function validDate(s){
 let r=norm(s).match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})$/);
 if(!r)return '';
 let [d,m,y]=r.slice(1).map(Number);if(d>999)[y,d]=[d,y];
 const dt=new Date(Date.UTC(y,m-1,d));
 return y>=1900&&y<=2100&&dt.getUTCDate()===d&&dt.getUTCMonth()===m-1?[d,m,y].map(n=>String(n).padStart(2,'0')).join('/'):''
}
export function dateKey(s){return validDate(s).split('/').reverse().join('')}
export function todayPE(){return new Date(Date.now()-18000000).toISOString().slice(0,10).replaceAll('-','')}
export function statusDate(state,expiry,today=todayPE()){
 let k=dateKey(expiry),s=norm(state);
 if(!k)return 'Sin verificar';
 if(s==='VENCIDO'&&k<=today)return 'Vencido';
 if(s==='VIGENTE'&&k>=today)return 'Vigente';
 return 'Revisar'
}
const lines=text=>String(text??'').split(/\r?\n/).map(norm).filter(Boolean);
const uniq=arr=>[...new Set(arr.filter(Boolean))];
function matches(value,expected){
 if(!value||value!==expected)throw Error('La placa del resultado no coincide con la solicitada.')
}
export function parseSoat(text,p){
 const a=lines(text),records=[];
 for(let i=0;i<a.length;i++){
  if(plate(a[i].replace(/^PLACA\s*:?\s*/,''))!==p)continue;
  let block=[];
  for(const x of a.slice(i+1,i+14)){
   if(plate(x)||/^(COMPRAR|CONSULTAR OTRA PLACA)$/.test(x))break;
   block.push(x)
  }
  const dates=[...block.join(' ').matchAll(/TU SOAT (VENCE|VENCIO) EL\s*:?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/g)];
  if(dates.length!==1)continue;
  let [,state,exp]=dates[0],vence=validDate(exp);
  if(!vence)continue;
   const field=rx=>uniq(block.flatMap((line,j)=>{
     const m=line.match(rx);if(!m)return [];
     const val=line.slice(m[0].length).trim()||block[j+1]||'';
     return words(val)&&!/(?:SOAT|COMPRAR|VER DETALL|CONSULTAR|VIGENCIA|^USO$|^CLASE$)/.test(val)?[val]:[]
   }));
   const uses=field(/^(?:TIPO DE USO|USO)(?: DEL VEHICULO| VEHICULAR)?(?:\s*:\s*|$)/);
   const types=field(/^(?:CLASE|TIPO DE VEHICULO)(?: DEL VEHICULO| VEHICULAR)?(?:\s*:\s*|$)/);
   const desc=block.slice(0,2).filter(v=>words(v)&&!/(SOAT|VER DETALL|MOSTRAR|CONSULTAR|^USO|^CLASE|^TIPO DE)/.test(v));
   if(uses.length>1||types.length>1)throw Error('La Positiva mostró datos contradictorios.');
   const uso=uses[0]||(!types.length&&desc.length===2?desc[1]:'');
   records.push({estado:state==='VENCE'?'Vigente':'Vencido',vence,tipo:types[0]||desc[0]||'',uso})

 }
 if(records.length!==1)throw Error('Busca una sola ficha de SOAT con la placa y su fecha de vencimiento.');
 return records[0]
}
const fields={
 placa:[/^(?:N[°ºO0.R]*\s*)?PLACA(?:\s+VIGENTE|\s+N[°ºO0.R]*)?/,plate],
 serie:[/^(?:(?:N[°ºO0.R]*|NUMERO)(?: DE)?\s+)?(?:V[I1]N(?:\s*\/\s*N[°ºO0.R]* DE SERIE)?|SERIE|CHASIS)/,vin],
 marca:[/^MARCA/,v=>words(v)&&!/[(\\){}\[\]]/.test(v)?v:''],modelo:[/^MODELO/,v=>words(v)||(/^\d{2,6}$/.test(v)?v:'')],
 anio:[/^AN[O0](?: DE)?(?: MODELO)?/,year],
 asientos:[/^(?:(?:N[°ºO0.R]*|NUMERO)(?: DE)?\s+)?ASIENTOS/,v=>/^[1-9]\d?$/.test(v)?v:''],
 color:[/^COLOR/,words],situacion:[/^ESTADO/,words],sede:[/^SEDE(?: REGISTRAL)?/,words],
 carroceria:[/^CARROCERIA/,words],categoria:[/^CATEGORIA/,v=>/^[LMNO][1-7]$/.test(v)?v:''],
 clase:[/^(?:CATEGORIA\s*\/\s*)?CLASE/,words],uso:[/^USO(?: DEL VEHICULO)?/,words],
 fecha:[/^FECHA(?: DE EMISION)?/,validDate]
};
const labels=Object.values(fields).map(([rx])=>new RegExp(rx.source+'(?:$|\\s*:|\\s+N[°º])'));
function readFields(text){
 const a=lines(text),out={};
 function add(k,v){if(v)(out[k]??=[]).push(v)}
 for(let j=0;j<a.length;j++){
  let x=a[j].replace(/^[|•]+\s*/,'');
  if(/^PLACA ANTERIOR|^PROPIETARIO|^NOMBRE|^TITULAR|^CONTRATANTE/.test(x))continue;
  for(const [k,[rx,valid]] of Object.entries(fields)){
   const m=x.match(rx);if(!m)continue;
   let value=x.slice(m[0].length);
   if(value&&!/^[ :=.|]/.test(value))continue;
   value=value.replace(/^[ :=.|]+/,'').trim()||a[j+1]||'';
   if(!labels.some(r=>r.test(value))&&!/^(ANOTACIONES|PLACA ANTERIOR|NRO DE MOTOR|PROPIETARIO|CONTACTO|DNI|PASAJEROS)\b/.test(value))add(k,valid(value));
  }
 }
 for(let j=0;j+7<a.length;j++){
  const p=plate(a[j]),s=vin(a[j+1]);
  if(p&&p===plate(a[j+7])&&s&&s===vin(a[j+2])){
   add('placa',p);add('serie',s);add('marca',words(a[j+5]));add('modelo',words(a[j+6]));
   let years=uniq(a.slice(j+8,j+16).map(year));if(years.length===1)add('anio',years[0]);
  }
 }
 return out
}
export function vehicle(text,p,recordSeries){
 const data=readFields(text),plates=uniq(data.placa||[]);
 if(plates.length!==1)throw Error('Falta la placa vigente o hay más de una en la ficha.');
 matches(plates[0],p);
 const out={};
 for(const k of ['marca','modelo','anio','serie','asientos','carroceria','categoria','situacion','sede','color']){
  const vals=uniq(data[k]||[]);
  if(vals.length===1)out[k]=vals[0];
  else if(vals.length>1)(out.conflicto??=[]).push(k)
 }
 if(!Object.keys(out).length)throw Error('La ficha solo contiene la placa. Prueba con la imagen completa.');
 if(recordSeries)recordSeries(uniq(data.serie||[]));
 return out
}
// Keep this rule specific to 17-character VINs read from an image. A chassis
// number, plate, document number or API response must not be silently rewritten.
export function ocrVehicle(rows,readings=[]){
 const out=consensus(rows);
 const candidates=uniq([...readings,...rows.map(r=>r.serie)]);
 const suspect=candidates.find(s=>s.length===17&&/[IOQ]/.test(s));
 if(!suspect)return out;
 const variants=uniq(candidates.map(s=>s.replace(/[OQ]/g,'0').replace(/I/g,'1')));
 if(variants.length!==1){
   delete out.serie;
   out.conflicto=uniq([...(out.conflicto||[]),'serie']);
   return out
 }
 delete out.serie;
 if(out.conflicto){
   out.conflicto=out.conflicto.filter(k=>k!=='serie');
   if(!out.conflicto.length)delete out.conflicto
 }
 out.revisionVin={original:suspect,sugerido:variants[0]};
 return out
}
export function reviewedVin(raw){
 const value=String(raw??'').toUpperCase().trim();
 return /^(?=.*[0-9])[A-HJ-NPR-Z0-9]{17}$/.test(value)?value:''
}
export function consensus(rows){
 const out={},diff=new Set(rows.flatMap(x=>x.conflicto||[]));
 for(const k of new Set(rows.flatMap(row=>Object.keys(row)))){
  if(k==='conflicto')continue;
  const values=uniq(rows.map(x=>x[k]));
  if(uniq(values.map(clean)).length>1)diff.add(k);
  else if(values.length&&!diff.has(k))out[k]=values[0]
 }
 if(diff.size)out.conflicto=[...diff];return out
}
export function person(text,id){
 const n=String(text).normalize('NFC').toUpperCase().split(/[\n\t]+/).map(t=>t.trim()).filter(Boolean);
 const docs=uniq([...n.join(' ').matchAll(/\b(\d{8})(?:[- ]\d)?\b/g)].map(x=>x[1]));
 if(!dni(id)||docs.length!==1||docs[0]!==id)throw Error('Verifica los ocho dígitos del DNI en el resultado.');
 const take=re=>{
  const j=n.findIndex(x=>re.test(norm(x)));if(j<0)return '';
  let match=norm(n[j]).match(re);
  let value=n[j].slice(match[0].length).trim()||n[j+1]||'';
  return validName(value)?value:''
 };
 const full=take(/^(?:NOMBRE COMPLETO|APELLIDOS Y NOMBRES)\s*:?\s*/);
 const last=take(/^APELLIDOS(?:\s*:|\s*$)\s*/)||[take(/^(?:PRIMER APELLIDO|APELLIDO PATERNO)\s*:?\s*/),take(/^(?:SEGUNDO APELLIDO|APELLIDO MATERNO)\s*:?\s*/)].filter(Boolean).join(' ');
 const first=take(/^(?:PRENOMBRES|NOMBRES)\s*:?\s*/);
 const nombre=full||(first&&last?first+' '+last:'');
 if(!validName(nombre)||!nombre.includes(' '))throw Error('DNI localizado sin nombre completo. Copia los campos con sus etiquetas.');
 return {nombre}
}
export function validName(s){return typeof s==='string'&&/^[A-Z][A-Z .'-]{1,110}$/.test(norm(s))&&!/^(?:DNI|FECHA|NACIONALIDAD|SEXO|ESTADO CIVIL|APELLIDOS|NOMBRES|PRENOMBRES|PRIMER APELLIDO|SEGUNDO APELLIDO)\b/.test(norm(s))}
export function certificate(text){
 if(!/IMPORTE DE LA PRIMA|CERTIFICADO (?:DE )?SOAT|SEGURO OBLIGATORIO DE ACCIDENTES DE TRANSITO/.test(norm(text)))return null;
 const data=readFields(text),row={};
 for(const k of ['placa','serie','marca','modelo','anio','asientos','clase','uso','fecha']){
  let a=uniq(data[k]||[]);if(a.length>1)return null;row[k]=a[0]||'';
 }
 if(!row.placa||!row.serie||!row.marca||!row.modelo||!row.clase||!row.uso||!row.fecha)return null;
 return row
}
export function training(rows){
 const groups=new Map(),labels=new Map(),byPlate=new Map();
 for(let row of rows){
  if(!row?.placa||!row.serie||!row.modelo||!row.marca||!row.clase||!row.uso||!validDate(row.fecha))continue;
  if(!groups.has(row.serie))groups.set(row.serie,[]);
  groups.get(row.serie).push(row);
  if(!byPlate.has(row.placa))byPlate.set(row.placa,[]);
  byPlate.get(row.placa).push(row)
 }
 let changes=0,vehicles=0;
 for(const observations of groups.values()){
  const classes=uniq(observations.map(x=>x.clase+'|'+x.uso));
  const keys=uniq(observations.map(x=>clean(x.marca)+' '+clean(x.modelo)));
  if(classes.length!==1||keys.length!==1){changes++;continue}
  const key='modelo|'+keys[0];
  if(!labels.has(key))labels.set(key,{});
  const v=labels.get(key);v[classes[0]]=(v[classes[0]]||0)+1;vehicles++;
 }
 return {tabla:Object.fromEntries(labels),vehicles,changes,byPlate}
}
export function historyFor(index,p){
 const list=index?.byPlate.get(p)||[];
 if(!list.length)return {};
 if(uniq(list.map(x=>x.serie)).length!==1)return {conflicto:['serie']};
 return [...list].sort((a,b)=>dateKey(b.fecha).localeCompare(dateKey(a.fecha)))[0]
}
export function classify(model,data,local){
 const make=clean(data.marca),mod=clean(data.modelo);
 const key='modelo|'+make+' '+mod;
 let localFound=local?.tabla[key],hits=localFound||model?.tabla?.[key];
 if(!make||!mod||!hits)return {n:0};
 let n=0;const cls=new Map(),usage=new Map();
 for(const [tag,count] of Object.entries(hits)){
  const [a,b]=tag.split('|');cls.set(a,(cls.get(a)||0)+count);usage.set(b,(usage.get(b)||0)+count);n+=count
 }
 const sort=arr=>Array.from(arr).sort((a,b)=>b[1]-a[1]);
 const classes=sort(cls),uses=sort(usage);
 if(!n)return {n:0};
 let candidate=classes[0][0],confidence=classes[0][1]/n;
 function predict(net){
  let [labels,w]=net,features=['bias','Kmodelo='+make+' '+mod,'marca='+make,'pref='+make+mod.slice(0,3),'mod='+mod];
  for(const key of ['categoria','carroceria','asientos'])if(data[key])features.push(key+'='+clean(data[key]));
  if(data.categoria&&data.carroceria)features.push('Kcarroceria='+data.categoria+' '+data.carroceria);
  if(data.categoria&&data.asientos)features.push('Kcategoria='+data.categoria+' '+data.asientos);
  const scores=labels.map((_,i)=>features.reduce((s,k)=>s+(w[k]?.[i]||0),0));
  return labels[scores.indexOf(Math.max(...scores))];
 }
 if(!localFound&&model?.clase&&candidate!==predict(model.clase))candidate='';
 const agree=localFound||!model?.uso||uses[0][0]===predict(model.uso);
 return {n,local:!!localFound,classes,uses,suggestion:n>=3&&confidence>=.9?candidate:'',use:agree&&n>=3&&uses.length===1?uses[0][0]:''}
}
export function compare(car={},previous={}){
 const conflicts=new Set([...(car.conflicto||[]),...(previous.conflicto||[])]);
 for(const k of ['serie','marca','modelo','anio','asientos']){
  if(car[k]&&previous[k]&&clean(car[k])!==clean(previous[k]))conflicts.add(k)
 }
 const combined={...car},fromFile=[];
 if(!conflicts.size&&car.serie&&previous.serie===car.serie){
  for(const k of ['marca','modelo','anio','asientos'])if(!car[k]&&previous[k]){combined[k]=previous[k];fromFile.push(k)}
 }
 return {combined,fromFile,conflicts:Array.from(conflicts)}
}
// A web result complements the API only if both refer to the same vehicle or policy.
export function supplement(kind,old,current){
 if(kind==='sunarp'){
  if(old.serie&&current.serie)return consensus([old,current]);
  return current
 }
 if(kind==='soat'&&old.vence===current.vence&&old.estado===current.estado&&
    (!old.serie||!current.serie||old.serie===current.serie)&&
    (!old.inicio||!current.inicio||old.inicio===current.inicio)){
   return {...old,...Object.fromEntries(Object.entries(current).filter(([,v])=>v))}
 }
 return current
}
export function provider(kind,payload,value){
 let obj=payload?.data||payload;if(Array.isArray(obj))obj=obj.length===1?obj[0]:null;
 if(!obj||typeof obj!=='object'||payload.success===false)throw Error('El proveedor no confirmó el resultado.');
 let pick=(...names)=>String(names.map(n=>obj[n]).find(x=>typeof x==='string'||typeof x==='number')??'').trim();
 if(!['soat','sunarp'].includes(kind))throw Error('Proveedor no válido.');
 matches(plate(pick('placa','plate','numero_placa')),value);
 if(kind==='soat'){
  const vence=validDate(pick('fecha_fin','fechaFin','fin_vigencia','fecha_vencimiento','fechaVencimiento','vencimiento')),state=norm(pick('estado','estado_soat'));
  if(!vence||!['VIGENTE','VENCIDO'].includes(state))throw Error('El proveedor no devolvió una vigencia inequívoca.');
  const ini=pick('fecha_inicio'),inicio=validDate(ini);
  if(ini&&(!inicio||dateKey(inicio)>dateKey(vence)))throw Error('Revisa las fechas de la póliza.');
  const seats=pick('asientos');
  return {estado:state==='VIGENTE'?'Vigente':'Vencido',vence,inicio,tipo:words(norm(pick('clase'))),uso:words(norm(pick('uso'))),
   asientos:/^[1-9]\d{0,2}$/.test(seats)?seats:'',serie:vin(norm(pick('serie'))),compania:words(norm(pick('compania')))}
 }
 const car={marca:words(norm(pick('marca','brand'))),modelo:words(norm(pick('modelo','model'))),anio:year(pick('anio_modelo','anio','año','year')),serie:vin(norm(pick('serie','numero_serie','vin','chasisSerial'))),color:words(norm(pick('color'))),sede:words(norm(pick('sede'))),situacion:words(norm(pick('situacion')))};
 if(!car.marca&&!car.modelo&&!car.serie)throw Error('La respuesta no incluye la ficha vehicular.');
 return Object.fromEntries(Object.entries(car).filter(([,v])=>v))
}
export function quote(text,p,id,nombre){
 const t=norm(text);
 const ps=uniq([...t.matchAll(/\bPLACA\s*:?\s*([A-Z0-9]{2,4}[ -]?[A-Z0-9]{2,4})(?![A-Z0-9])/g)].map(x=>plate(x[1])));
 const docs=uniq([...t.matchAll(/\bDNI\s*:?\s*(\d{8})(?!\d)/g)].map(x=>x[1]));
 const a=[...t.matchAll(/PRECIO A PAGAR\s*:?\s*S\/\s*\.?\s*((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\.[0-9]{2})(?![\d.,])/g)];
 const tokens=t.match(/[A-Z0-9]+/g)||[],expected=norm(nombre).match(/[A-Z]+/g)||[];
 const key=[...expected].sort().join(' ');
 if(!dni(id)||!plate(p)||ps.length!==1||ps[0]!==p||docs.length!==1||docs[0]!==id||expected.length<2||!tokens.some((_,i)=>tokens.slice(i,i+expected.length).sort().join(' ')===key)||!t.includes('PRECIO DE SOAT')||!t.includes('DESCARGAR COTIZACION')||a.length!==1)return '';
 const price=Number(a[0][1].replaceAll(',',''));
 return price>0&&price<100000?'S/ '+price.toFixed(2):''
}

export function elDni(text,id){
 const a=String(text).normalize('NFC').split(/\r?\n/);
 if(!dni(id))throw Error('Falta un DNI válido.');
 const rows=a.map(t=>t.split('\t').map(x=>x.trim().toUpperCase())).filter(r=>r.length===4&&r[0]===id);
 const parts=rows[0]?.slice(1);
 if(rows.length>1||uniq([...String(text).matchAll(/\b(\d{8})\b/g)].map(m=>m[1])).length>1)throw Error('Copia solo la fila de la persona consultada.');
 if(rows.length===1&&parts.every(validName)){
  const [nombres,paterno,materno]=parts;
  return {nombres,paterno,materno,nombre:parts.join(' ')}
 }
 const list=a.map(x=>x.trim().toUpperCase()).filter(Boolean);
 function get(label){
  const i=list.findIndex(s=>label.test(norm(s)));if(i<0)return '';
  const v=list[i].slice(norm(list[i]).match(label)[0].length).trim()||list[i+1]||'';
  return validName(v)?v:''
 }
 const nombres=get(/^NOMBRES(?:\s*:|\s*$)\s*/),paterno=get(/^(?:APELLIDO PATERNO|PRIMER APELLIDO)\s*:?\s*/),materno=get(/^(?:APELLIDO MATERNO|SEGUNDO APELLIDO)\s*:?\s*/);
 const {nombre}=person(text,id);
 if(nombres&&paterno&&materno){
   if(![nombres+paterno+materno,paterno+materno+nombres].some(v=>clean(v)===clean(nombre)))throw Error('Los nombres y apellidos no coinciden.');
   return {nombres,paterno,materno,nombre:[nombres,paterno,materno].join(' ')}
 }
 return {nombre}
}
export function copyRows(rows,mode='text'){
 const safe=value=>{
  const v=String(value??'').replace(/[\t\n\r]/g,' ').trim();
  return mode==='excel'&&/^[=+\-@]/.test(v)?"'"+v:v
 };
 if(mode==='headers')return rows.map(([label])=>safe(label)).join('\t');
 if(mode==='excel')return rows.map(([,value])=>safe(value)).join('\t');
 return rows.filter(([,value])=>value).map(([label,value])=>label+'  '+safe(value)).join('\r\n')
}

// Only accept the details of the already matched quote. Never infer dates from the prior SOAT.
export function brokerData(text,placa,doc,nombre,series){
 const amount=quote(text,placa,doc,nombre);
 if(!amount)throw Error('No coinciden el contratante, la placa y un único precio del portal.');
 const a=lines(text);
 const take=(rx,valid)=>{
  const result=[];
  for(let j=0;j<a.length;j++){
   const m=a[j].match(rx);if(!m)continue;
   const raw=a[j].slice(m[0].length).trim()||a[j+1]||'';
   const value=valid(raw);if(value)result.push(value);
  }
  return uniq(result).length===1?result[0]:''
 };
 const serial=take(/^(?:NRO?[.°º]? DE )?(?:SERIE\s*\/\s*CHASIS|CHASIS|SERIE)\s*:?\s*/,vin);
 if(serial&&series&&serial!==series)throw Error('La serie de la cotización difiere de la ficha.');
 const date=x=>validDate(x.replace(/\s/g,''));
 const inicio=take(/^INICIO DE VIGENCIA\s*\*?\s*:?\s*/,date);
 const fin=take(/^FIN DE VIGENCIA\s*\*?\s*:?\s*/,date);
 if(inicio&&fin&&dateKey(fin)<=dateKey(inicio))throw Error('Revisa las fechas de la cotización.');
 const seats=take(/^(?:NRO?[.°º]? DE )?ASIENTOS\s*:?\s*/,fields.asientos[1]);
 const phone=take(/^(?:CEL|CELULAR)\s*:?\s*/,x=>/^9\d{8}$/.test(x)?x:'');
 const email=take(/^CORREO(?: ELECTRONICO)?\s*:\s*/,x=>/^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,20}$/.test(x)?x:'');
 const zona=take(/^ZONA DE CIRCULACION\s*:\s*/,words),uso=take(/^USO DEL VEHICULO\s*:\s*/,words),clase=take(/^CLASE\s*:\s*/,words);
 const version=take(/^MODELO Y VERSION ESPECIFICA\s*:\s*/,x=>/^ANO|^NRO|^USO|^ZONA/.test(x)?'':words(x));
 const forma=take(/^FORMA DE PAGO\s*[:*]?\s*/,x=>['EFECTIVO','CANALES DIGITALES'].includes(x)?x:'');
 const envio=take(/^ENVIAR LINK POR\s*[:*]?\s*/,x=>['MENSAJE DE TEXTO','CORREO ELECTRONICO','WHATSAPP'].includes(x)?x:'');
 const responsable=norm(text).includes('CONTRATANTE Y RESPONSABLE DE PAGO')?nombre:'';
 return {amount,inicio,fin,seats,phone,email,zona,uso,clase,forma,envio,responsable,version}
}

export function excelHTML(rows){
 const text=copyRows(rows,'excel');
 return '<table><tr>'+text.split('\t').map(v=>'<td style="mso-number-format:\'\\@\'">'+v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</td>').join('')+'</tr></table>'
}
export function renewalIndex(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error('Base vacía');
 const index=new Map();
 for(const row of rows){
  if(!row||!['placa','fin','inicio','poliza','nombre','serie','clase','uso'].every(k=>typeof row[k]==='string'&&row[k].trim())||!/^([A-Z0-9]{6,7})$/.test(row.placa)||![row.inicio,row.fin].every(x=>/^\d{4}-\d\d-\d\d$/.test(x)&&new Date(x).toISOString().slice(0,10)===x)||row.fin<=row.inicio||!['marca','modelo','anio','asientos','dni'].every(k=>typeof row[k]==='string')||row.dni&&!/^\d{8}$/.test(row.dni))throw Error('Base inválida');
  const old=index.get(row.placa);
  if(!old||old.fin<row.fin)index.set(row.placa,row);
  else if(old.fin===row.fin&&JSON.stringify(old)!==JSON.stringify(row))index.set(row.placa,{...old,ambiguous:true});
 }
 return index
}
export function expired(index,p,today=todayPE()){
 const r=index.get(p);
 if(r&&!r.ambiguous&&r.fin.replaceAll('-','')<today)return r;
}

export function quoteFields(v,soat,plan,input){
 const d=plan.defaults||{};
 const known=v.asientos||(soat?.serie===v.serie?soat?.asientos:null);
 const clase={'PICK UP DOBLE CABINA':'Cmta. Pick Up/Doble Cabina','CAMIONETA RURAL HASTA 9 ASIENTOS':'Camioneta Rural hasta 9 Astos'}[d.clase]||d.clase;
 return {serie:v.serie,marca:v.marca,modelo:v.modelo,anio:v.anio,
   asientos:d.autoriksha?'4':known||d.asientos||null,
   clase:input.clase||(d.autoriksha?'Mototaxi':soat?.tipo?'':clase)||'',
   uso:d.autoriksha?'Urbano':input.uso||soat?.uso||d.uso,
   zona:input.zona||plan.zona||'ICA'}
}
