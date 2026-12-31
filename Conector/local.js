if(location.origin==='__ORIGIN__' && location.pathname==='/' &&
   document.querySelector('meta[name=josh-soat][content="3.6.0"]')){
 const emit=data=>window.postMessage({bridge:'josh-res',version:'3.6.0',...data},location.origin);
 window.addEventListener('message',event=>{
   if(event.source!==window||event.origin!==location.origin||event.data?.bridge!=='josh-req')return;
   const {action,id,keys,placa,dni,key,plan,caseId}=event.data;
   if(action==='hello'){emit({action:'connected'});return}
   if(!['start','cancel','focus'].includes(action))return;
   chrome.runtime.sendMessage({action,id,keys,placa,dni,key,plan,caseId}).catch(()=>emit({action:'disconnected'}));
 });
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
   if(msg.key!=='broker'||!msg.text){emit(msg);return}
   const finish=ok=>{clearTimeout(timer);window.removeEventListener('message',ack);reply(ok)};
   const ack=e=>{if(e.source===window&&e.origin===location.origin&&e.data?.bridge==='josh-req'&&e.data.action==='priceAccepted'&&e.data.id===msg.id)finish(true)};
   const timer=setTimeout(()=>finish(false),5000);
   window.addEventListener('message',ack);emit(msg);return true
 });
 emit({action:'connected'});
}

