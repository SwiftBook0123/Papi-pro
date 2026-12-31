const urls={
 sunarp:'https://consultavehicular.sunarp.gob.pe/consulta-vehicular/inicio',
 soat:'https://comprar.lapositiva.com.pe/consulta_soat/',
 dni:'https://eldni.com/pe/buscar-datos-por-dni',
 broker:'https://web.lapositiva.com.pe/ColocacionSeguros/IndividualSoatSales'
};
const local='__ORIGIN__/';
const store=chrome.storage.session;
const cancelled=new Set();
const get=async id=>(await store.get(String(id)))[id];
const send=(tab,d)=>chrome.tabs.sendMessage(tab,d).catch(()=>{});
async function closeSources(localID,caseId){
 if(!caseId)return;
 const entries=Object.entries(await store.get(null)).filter(([k,v])=>k.startsWith('source:')&&v.localID===localID&&v.caseId===caseId);
 await Promise.all(entries.map(async ([k,v])=>{
   const tab=Number(k.slice(7));
   if(tab===localID||!['sunarp','soat','dni'].includes(v.key))return;
   const href=await send(tab,{action:'ownedSource',key:v.key,caseId});
   if(typeof href!=='string')return;
   const url=new URL(href),target=new URL(urls[v.key]);
   if(url.origin!==target.origin)return;
   if(v.key==='sunarp'?!url.pathname.startsWith('/consulta-vehicular/'):!url.pathname.startsWith(target.pathname))return;
   await store.remove(String(tab));
   await chrome.tabs.remove(tab).catch(()=>{})
 }));
 await store.remove(entries.map(([k])=>k))
}

async function remove(localID,id){
 const entries=await store.get(null);
 await store.remove(Object.keys(entries).filter(k=>entries[k].localID===localID&&(!id||id===entries[k].id)));
}
chrome.tabs.onRemoved.addListener(async tab=>{
 const job=await get(tab);
 const linked=job?.key==='broker'&&Object.entries(await store.get(null)).some(([k,j])=>k!==String(tab)&&j.id===job.id&&j.localID===job.localID);
 if(job&&!linked&&!job.done)await send(job.localID,{id:job.id,key:job.key,code:'cancel',error:'Pestaña cerrada. Puedes reintentar.'});
 await store.remove([String(tab),"source:"+tab]);await remove(tab)
});
chrome.tabs.onCreated.addListener(async tab=>{
 if(!tab.openerTabId)return;
 const j=await get(tab.openerTabId);
 if(j?.key==='broker'&&j.deadline>Date.now())await store.set({[tab.id]:j})
});
async function handle(msg,sender){
 if(!sender.tab||sender.frameId!==0)return;
 const tab=sender.tab.id;
 if(sender.url===local){
  if(msg.action==='cancel'){
   cancelled.add(msg.id);if(cancelled.size>80)cancelled.delete(cancelled.values().next().value);
   await remove(tab,msg.id);return
  }
  if(msg.action==='focus'){
   const entry=Object.entries(await store.get(null)).reverse().find(([,j])=>j.localID===tab&&j.key===msg.key&&j.id===msg.id&&j.deadline>Date.now());
   if(entry)await chrome.tabs.update(Number(entry[0]),{active:true});return
  }
  if(msg.action!=='start'||!Array.isArray(msg.keys)||!/^[A-Z0-9]{6}$/.test(msg.placa)||!/\d/.test(msg.placa)||!/^[0-9a-f-]{20,50}$/i.test(msg.id))return;
  if(msg.dni&&!/^\d{8}$/.test(msg.dni))return;
  for(const key of [...new Set(msg.keys)].sort((a,b)=>Number(a==="soat")-Number(b==="soat"))){
   if(cancelled.has(msg.id))return;
   if(!Object.hasOwn(urls,key)||(['broker','dni'].includes(key)&&!msg.dni))continue;
   const publicPlate=key==='sunarp'||key==='soat';
   const j={caseId:msg.caseId,plan:key==="broker"?msg.plan:undefined,localID:tab,key,id:msg.id,placa:publicPlate||key==='broker'?msg.placa:'',dni:publicPlate?'':msg.dni,
    deadline:Date.now()+480000};
   let page;
   try{
    page=await chrome.tabs.create({active:key==='soat'||key==='broker'||msg.keys.length===1,url:'about:blank'});
    if(cancelled.has(msg.id)){await chrome.tabs.remove(page.id);return}
    await store.set({[page.id]:j,...(key!=='broker'&&msg.caseId?{['source:'+page.id]:{localID:tab,caseId:msg.caseId,key}}:{})});
    if(cancelled.has(msg.id)){await store.remove(String(page.id));await chrome.tabs.remove(page.id);return}
    await chrome.tabs.update(page.id,{url:urls[key]})
   }catch{
    if(page)await store.remove(String(page.id));
    await send(tab,{key,id:j.id,error:'No se pudo abrir la fuente. Prueba en modo asistido.'})
   }
  }
  return
 }
 const job=await get(tab);
 if(!job||job.deadline<Date.now()||job.done){await store.remove(String(tab));return}
 const current=new URL(sender.url),target=new URL(urls[job.key]);
 if(current.origin!==target.origin)return;
 if(job.key==='dni'&&current.pathname.replace(/\/$/,'')!==target.pathname)return;
 if(job.key==='soat'&&!current.pathname.startsWith(target.pathname))return;
 if(job.key==='sunarp'&&!current.pathname.startsWith('/consulta-vehicular/'))return;
 if(msg.action==='job')return job;
 if(msg.id!==job.id)return;
 if(msg.action==='rejectedBlank'){
  if(job.key!=='soat'||!job.submitted||job.manual||job.recovered)return false;
  await store.set({[tab]:{...job,submitted:false,recovered:true}});return true
 }
 if(msg.action==='submitted'){
  if(job.manual||job.submitted||job.key==='broker')return false;
  await store.set({[tab]:{...job,submitted:true}});return true
 }
 if(msg.action==='update'){
  if(msg.manual&&msg.progress)await store.set({[tab]:{...job,manual:true}});
  if(!msg.progress){if(job.key==='broker')await remove(job.localID,job.id);else await store.remove(String(tab))}
  const d={key:job.key,id:job.id,progress:msg.progress,manual:!!(msg.manual||msg.needsUser),code:msg.code,error:msg.error,text:msg.text,img:msg.img};
  const accepted=await send(job.localID,d);
  if(job.key==='broker'&&msg.text){
    if(accepted===true)await closeSources(job.localID,job.caseId).catch(()=>{});
    return accepted===true
  }
  if(!msg.progress&&!msg.error&&job.key!=='broker'){
    if(msg.text||msg.img)await chrome.tabs.remove(tab).catch(()=>{});
    if(job.key==='soat'){
      const sun=Object.entries(await store.get(null)).find(([,j])=>j.id===job.id&&j.localID===job.localID&&j.key==='sunarp');
      if(sun)await chrome.tabs.update(Number(sun[0]),{active:true}).catch(()=>{})
    }
    if(!(Object.values(await store.get(null)).some(x=>x.id===job.id)))await chrome.tabs.update(job.localID,{active:true}).catch(()=>{})
  }
 }
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{handle(msg,sender).then(reply,()=>reply(null));return true});
