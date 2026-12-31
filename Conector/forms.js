// Only interact with visible form fields scoped to a pending request.
// Never select a verification method, inspect a security widget or submit a sale.
(async()=>{
 const job=await chrome.runtime.sendMessage({action:'job'});if(!job)return;
 const {id,key,placa,dni,deadline}=job;
 if(key!=='broker'&&job.caseId)chrome.runtime.onMessage.addListener((m,_,reply)=>{
   if(m.action==='ownedSource'&&m.caseId===job.caseId&&m.key===key)reply(location.href)
 });
 const send=data=>chrome.runtime.sendMessage({action:'update',id,...data});
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
 const clean=v=>norm(v).replace(/[^0-9A-Z]/g,'');
 const shown=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const all=q=>[...document.querySelectorAll(q)].filter(shown);
 const only=a=>a.length===1?a[0]:null;
 const inputs=()=>all('input').filter(e=>['text','tel','search','number'].includes(e.type)&&!e.disabled&&!e.readOnly);
 const label=e=>norm([e.id,e.name,e.placeholder,e.getAttribute?.('aria-label'),...[...(e.labels||[])].map(l=>l.innerText)].join(' '));
 const fill=(e,v)=>{
   if(!e||(e.value&&clean(e.value)!==v))return false;
   e.focus();
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);
   e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));e.blur();
   return clean(e.value)===v;
 };
 const button=labels=>only(all('button,[role=button],input[type=submit]').filter(e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&labels.includes(norm(e.innerText||e.value).replace(/^[^A-Z0-9]+/,''))));
 const active=async()=>Date.now()<deadline&&(await chrome.runtime.sendMessage({action:'job'}))?.id===id;

// La Positiva normally treats Consultar as acknowledgement. Its secondary purposes
// checkbox is independent and must stay in the state chosen by the visitor.
function acceptForLookup(all,norm,visible,id,clean,sent){
 const terms=/\b(TERMINOS Y CONDICIONES|CONDICIONES (DE (USO|LA CONSULTA|CONSULTA)|DEL SERVICIO)|POLITICAS? DE PRIVACIDAD)\b/;
 const unrelated=/SECUNDARI|OPCIONAL|MARKETING|PUBLICI|COMERCIAL|CONTACT(A|O)|OFERTA|PROMOCI|PUBLICIT|PROSPECCION|RECIBIR|TERCEROS|COOKIES?|RENOVACI|SUSCRI|COMPR(A|AR)|PAG(O|AR)|EMITIR|REGISTRAR|CONTRATA|COTIZA|NEWSLETTER|VENTA|CAPTCHA|VERIFICACION DE SEGURIDAD|NO ACEPTO/;
 const enabled=e=>visible(e)&&!e.disabled&&!e.matches(':disabled')&&e.getAttribute('aria-disabled')!=='true'&&getComputedStyle(e).pointerEvents!=='none';
 const hasPlate=all('input').some(e=>(/(?:^|[-_])Input_Placa$/i.test(e.id)||norm(e.placeholder)==='INGRESA TU PLACA'||norm(e.name)==='PLACA')&&clean(e.value)===id);
 const dialog=all('dialog[open],[role=dialog],[aria-modal=true],.modal,.popup-dialog');
 const policyDialog=dialog.filter(e=>terms.test(norm(e.innerText))&&!unrelated.test(norm(e.innerText))&&
   (hasPlate||sent||/CONSULTA (?:DE |DEL |TU |EL ESTADO DE TU )?SOAT/.test(norm(e.innerText))));
 const allowed=e=>hasPlate||policyDialog.some(d=>d.contains(e));
 const seen=window.__joshTerms||(window.__joshTerms=new Set());
 const clickOnce=(item,key)=>{
   if(seen.has(key))return 'termsReview';
   seen.add(key);item.click();return 'accepted'
 };
 const candidates=all('input[type=checkbox],[role=checkbox]').filter(e=>enabled(e)&&allowed(e)&&!e.checked&&e.getAttribute('aria-checked')!=='true');
 const approvals=candidates.filter(e=>{
   const linked=(e.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).map(x=>document.getElementById(x)?.innerText);
   const bound=[...(e.labels||[])].map(l=>l.innerText);
   const context=norm([...new Set([...bound,...linked,e.getAttribute('aria-label'),e.closest('label')?.innerText].filter(Boolean))].join(' '));
   const local=norm(e.parentElement?.innerText);
   const name=context||((local.length<165&&e.parentElement?.querySelectorAll('input[type=checkbox],[role=checkbox]').length===1)?local:'');
   const required=e.required||e.getAttribute('aria-required')==='true'||/\bOBLIGATORI[OA]\b|\*/.test(name);
   return !!name&&terms.test(name)&&!unrelated.test(name+' '+norm([e.id,e.name].join(' ')))&&
     (required||/^(?:HE LEIDO Y )?ACEPTO (?:LOS |LAS |LA )?(?:TERMINOS Y CONDICIONES|CONDICIONES (?:DE USO|DE (?:LA )?CONSULTA)|POLITICAS? DE PRIVACIDAD)(?: (?:DE LA POSITIVA|DEL SOAT|DE LA CONSULTA|PARA CONSULTAR (?:EL |MI )?SOAT))?[.* ]*$/.test(name));
 });
 if(approvals.length>1)return 'termsReview';
 if(approvals.length===1)return clickOnce(approvals[0],'checkbox');
 const actions=all('button,[role=button],input[type=button]').filter(b=>{
   if(!enabled(b)||!allowed(b))return false;
   const title=norm(b.innerText||b.value||b.getAttribute('aria-label'));
   if(unrelated.test(title))return false;
   if(/^(ACEPTAR|ACEPTO|ACEPTAR Y CONTINUAR)$/.test(title))return policyDialog.some(d=>d.contains(b));
   return /^(?:ACEPTAR|ACEPTO) (?:LOS |LAS |LA )?(?:TERMINOS Y CONDICIONES|CONDICIONES(?: DE USO| DE (?:LA )?CONSULTA)?|POLITICAS? DE PRIVACIDAD)$/.test(title);
 });
 if(actions.length===1)return clickOnce(actions[0],'button');
 if(actions.length>1||policyDialog.length)return 'termsReview';
 return '';
}

// La Positiva may replace or clear its input while mounting the form.
// Keep a bounded edit budget across replacements. A user edit always wins.
const plateForm={field:null,writes:0,stable:0,invalid:0,editing:false,user:false,autoSent:false,blankSince:null,recovered:false};
let activeField=null;
async function writeVisiblePlate(box,value,clean){
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 box.focus({preventScroll:true});
 if(box.value||!box.isConnected)return;
 plateForm.editing=true;
 try{
   // Some controlled inputs commit on one text insertion, others after each key.
   // Never redirect a keyboard event to a different element in an inactive tab.
   const single=plateForm.writes===3||plateForm.recovered||document.activeElement!==box;
   if(single){
      const data={inputType:'insertText',data:value,composed:true,bubbles:true};
      if(!box.dispatchEvent(new InputEvent('beforeinput',{...data,cancelable:true}))||box.value||!box.isConnected)return;
      setter.call(box,value);
      box.dispatchEvent(new InputEvent('input',data))
   }
   for(let i=0;!single&&i<value.length;i++){
     if(!box.isConnected||clean(box.value)!==value.slice(0,i))return;
     if(i)await wait(75);
     if(plateForm.user||!box.isConnected||clean(box.value)!==value.slice(0,i))return;
     const key=value[i],attrs={key,bubbles:true,cancelable:true,code:(/\d/.test(key)?'Digit':'Key')+key};
     if(!box.dispatchEvent(new KeyboardEvent('keydown',attrs)))return;
     const data={data:key,inputType:'insertText',bubbles:true,composed:true};
     if(!box.dispatchEvent(new InputEvent('beforeinput',{...data,cancelable:true})))return;
     if(!box.isConnected||clean(box.value)!==value.slice(0,i))return;
     setter.call(box,box.value+key);
     box.dispatchEvent(new InputEvent('input',data));
     box.dispatchEvent(new KeyboardEvent('keyup',attrs));
   }
   if(box.isConnected){
     box.dispatchEvent(new Event('change',{bubbles:true}));
     box.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',code:'Tab',bubbles:true}));
     box.blur();
     box.dispatchEvent(new KeyboardEvent('keyup',{key:'Tab',code:'Tab',bubbles:true}))
   }
 }finally{
   if(document.activeElement===box)box.blur();
   plateForm.editing=false
 }
}
async function portal(k,id,submitted,manual,claim){
 // Run only in the requested, visible public form. The host never passes tokens or other fields.
 const targets={dni:'eldni.com',sunarp:'consultavehicular.sunarp.gob.pe',soat:'comprar.lapositiva.com.pe'};
 if(location.protocol!=='https:'||location.host!==targets[k]||!document.body)return null;
 if(!(k==='dni'?/^\d{8}$/:/^(?=.*[0-9])[A-Z0-9]{6}$/).test(id))return null;
 const path=location.pathname;
 if(k==='dni'?!/^\/pe\/buscar-datos-por-dni\/?$/.test(path):!path.startsWith(k==='soat'?'/consulta_soat/':'/consulta-vehicular/'))return null;
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toUpperCase();
 const clean=s=>norm(s).replace(/[^A-Z0-9]/g,'');
 const visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
 const all=q=>[...document.querySelectorAll(q)].filter(visible);
 const text=(document.body.innerText||'').slice(0,32000), normal=norm(text);
 const labels=k==='dni'?['BUSCAR DATOS','BUSCAR POR DNI']:k==='sunarp'?['REALIZAR BUSQUEDA','CONSULTAR','BUSCAR']:['CONSULTAR','CONSULTAR SOAT','CONSULTAR MI SOAT','CONSULTAR PLACA','CONSULTAR VIGENCIA','CONSULTAR VIGENCIA DEL SOAT','CONSULTAR MI PLACA','VER VIGENCIA'];
 const isSearch=b=>!!b&&labels.includes(norm(b.innerText||b.value||b.getAttribute('aria-label')).replace(/^[^A-Z0-9]+/,'').replace(/^(?:SEARCH|MANAGE_SEARCH|FIND_IN_PAGE|PERSON_SEARCH)\s+/,''));
 const seen=window.__joshRequested===id;
 const sent=!!submitted||seen;
 const plateError=k==='soat'&&/DEBES INGRESAR UNA PLACA VALIDA|FORMATO DE PLACA INVALIDO/.test(normal);
 if(k==='dni'){
   // The history table and copy buttons below the active result are never a data source.
   const byId=['dni2','completos','nombres','apellidop','apellidom'].map(key=>document.getElementById(key));
   const fields=byId.every(e=>visible(e)&&e.readOnly)?byId:all('input[readonly]').filter(e=>e.type!=='password'&&!e.closest('[id*="historial" i]'));
   const v=fields.map(e=>e.value.trim());
   if((sent||manual)&&v[0]===id&&v.length>=5&&v.slice(2,5).every(x=>x&&x.length<81)&&
     [v.slice(2,5),[v[3],v[4],v[2]]].some(arr=>clean(arr.join(''))===clean(v[1])))
      return {state:'text',value:[id,...v.slice(2,5)].join('\t')};
   const hits=all('table').filter(e=>!e.closest('[id*="historial" i],[class*="historial" i]')&&
      norm(e.innerText).startsWith('DNI NOMBRES APELLIDO PATERNO APELLIDO MATERNO'))
      .flatMap(t=>[...t.querySelectorAll('tr')].filter(visible))
      .map(row=>[...row.querySelectorAll('td')].map(e=>e.innerText.trim())).filter(a=>a.length===4&&a[0]===id);
   if(hits.length===1&&(sent||manual))return {state:'text',value:hits[0].join('\t')};
 }else if(k==='soat'&&(sent||manual)&&/TU SOAT (VENCE|VENCIO) EL/.test(normal)){
   const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
   const indexes=lines.map((s,i)=>clean(s.replace(/^placa\s*:?/i,''))===id?i:-1).filter(i=>i>=0);
   if(indexes.length===1){
      const slice=lines.slice(indexes[0],indexes[0]+14);
      const more=all('button,[role=button],summary,a').filter(e=>!e.disabled&&/^(VER DETALLE|VER DETALLES|VER DATOS DEL VEHICULO|VER DATOS DEL SOAT|MOSTRAR DETALLES)$/.test(norm(e.innerText))&&e.getAttribute('aria-expanded')!=='true'&&(!e.href||e.href.split('#')[0]===location.href.split('#')[0]));
      const before=norm(slice.slice(1).join(' ')).split('TU SOAT')[0];
      if(!plateForm.expanded&&more.length===1&&(!before.trim()||more[0].getAttribute('aria-expanded')==='false')&&await active()){
        plateForm.expanded=true;more[0].click();return {state:'readingUsage'}
      }
      const signature=slice.join('\n');
      if(plateForm.result!==signature){plateForm.result=signature;plateForm.since=Date.now();return {state:'readingUsage'}}
      if(Date.now()-plateForm.since<1600)return {state:'readingUsage'};

      if(/TU SOAT (VENCE|VENCIO) EL\s*:?\s*\d{1,2}[./-]\d{1,2}[./-]\d{4}/.test(norm(slice.join(' '))))
        return {state:'text',value:slice.join('\n').slice(0,4000)};
   }
 }else if(k==='sunarp'&&(sent||manual||activeField)&&/REALIZAR OTRA BUSQUEDA|CONSULTAR OTRA PLACA|NUEVA BUSQUEDA/.test(normal)){
   // Read the vehicle card only after SUNARP has displayed the result. Never inspect a verification frame.
   const candidates=all('img,canvas').filter(i=>{
      const w=i.naturalWidth||i.width,h=i.naturalHeight||i.height;
      return (i.tagName==='CANVAS'||(i.complete&&i.naturalWidth))&&w>=255&&h>w&&h/w<2.1&&w*h<=12000000&&
       !/LOGO|MODELO TARJETA|EJEMPLO|CAPTCHA|VERIFICACION/.test(norm([i.alt,i.title,i.id,i.className].join(' ')))
   });
   if(candidates.length===1){
      const img=candidates[0],c=document.createElement('canvas');
      c.width=img.naturalWidth||img.width;c.height=img.naturalHeight||img.height;
      try {
        c.getContext('2d').drawImage(img,0,0);
        const value=c.toDataURL('image/png');
        if(value.length>200&&value.length<7600000)return {state:'image',value};
      }catch{}
      return {state:'blockedImage'};
   }
   return {state:'reading'};
 }
 if(sent&&/NO SE ENCONTRO|SIN RESULTADOS|NO SE ENCONTRARON|NO ENCONTRAMOS TU PLACA/.test(normal))return {state:'empty'};
 if(k==='soat'&&/403 ERROR|REQUEST COULD NOT BE SATISFIED|ACCESO DENEGADO/.test(normal))return {state:'denied'};
 if(k==='soat'&&!manual){
   const decision=acceptForLookup(all,norm,visible,id,clean,sent);
   if(decision)return {state:decision};
 }
 if(sent){
   // Only a persistent, explicit, client-side rejection of an EMPTY field permits
   // one repair. A slow response, a challenge or an unknown result is never retried.
   if(plateError&&all('input').some(e=>/(?:^|[-_])Input_Placa$/i.test(e.id)&&!e.value.trim())){
     const f=plateForm;
     if(manual||f.user||!f.autoSent)return {state:'review'};
     f.blankSince??=Date.now();
     if(Date.now()-f.blankSince<1600)return {state:'waiting'};
     if(f.recovered)return {state:'unretained'};
     if(all('button,[role=button],input[type=submit]').filter(e=>isSearch(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true').length!==1)return {state:'waiting'};
     return {state:'rejectedBlank'}
   }
   plateForm.blankSince=null;
   if(plateError&&all('input').some(e=>clean(e.value)===id))return {state:'invalid'};
   return {state:'waiting'}
 }
 const eligible=all('input').filter(e=>['text','tel','search','number'].includes(e.type)&&!e.disabled&&!e.readOnly&&!e.closest('[id*="historial" i]'));
 const specific=eligible.filter(e=>k==='dni'?e.id==='dni'||e.name==='dni':
   k==='sunarp'?e.id==='nroPlaca'||e.getAttribute('formcontrolname')==='nroPlaca':
   /(?:^|[-_])Input_Placa$/i.test(e.id)||norm(e.placeholder)==='INGRESA TU PLACA');
 const inputs=specific.length?specific:eligible.filter(e=>{
    const t=norm([e.placeholder,e.name,e.id,e.getAttribute('aria-label'),e.getAttribute('formcontrolname'),...[...(e.labels||[])].map(l=>l.innerText)].join(' '));
    return k==='dni'?/DNI|DOCUMENTO/.test(t):/PLACA|ABC.?123/.test(t)
 });
 if(inputs.length!==1)return {state:'loading'};
 const box=inputs[0];
 activeField=box;
 if(!window.__joshWatch){
    window.__joshWatch=true;
    document.addEventListener('click',ev=>{
        const b=ev.target.closest?.('button,[role=button],input[type=submit]');
        const current=activeField;
        if(isSearch(b)&&current?.isConnected&&window.__joshRequested!==id&&clean(current.value)===id){
           window.__joshRequested=id;void claim().catch(()=>{})
        }
    },true);
    if(k==='soat')document.addEventListener('input',ev=>{
       if(ev.isTrusted&&!plateForm.editing&&ev.target===plateForm.field)plateForm.user=true
    },true);
 }
 if(k==='soat'){
   const f=plateForm;
   if(f.field!==box){
     f.field=box;f.stable=f.invalid=0;
     return {state:'loading'}
   }
   if((manual||f.user)&&clean(box.value)!==id)return {state:'review'};
   if(!box.value.trim()){
     f.stable=f.invalid=0;
     if(f.writes>=3)return {state:'unretained'};
     f.writes++;
     box.click();await writeVisiblePlate(box,id,clean);
     return {state:f.writes===1?'entering':'recovering'}
   }
   if(clean(box.value)!==id)return {state:'review'};
   // A validation error may remain on screen for a render after typing.
   if(plateError){
     f.stable=0;
     return {state:++f.invalid>=3?'invalid':'checking'}
   }
   f.invalid=0;
   if(++f.stable<2)return {state:'checking'};
 }
 if(!box.value.trim()){
   if(k==='sunarp'&&!window.__joshPositioned){
     const r=box.getBoundingClientRect();
     if(r.top>innerHeight*.55||r.bottom<0)box.scrollIntoView({block:'start'});
     window.__joshPositioned=true;
   }
   if(box.dataset.joshAutofill===id)return {state:'review'};
   box.dataset.joshAutofill=id;
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(box,id);
   box.dispatchEvent(new Event('input',{bubbles:true}));
   box.dispatchEvent(new Event('change',{bubbles:true}));
   if(document.activeElement===box)box.blur();
   return {state:'filled'};
 }
 if(clean(box.value)!==id)return {state:'review'};
 if(manual)return {state:'manual'};
 const buttons=all(k==='soat'?'button,[role=button],input[type=submit],input[type=button],a':'button,[role=button],input[type=submit]').filter(isSearch);
 const willing=buttons.filter(b=>!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.matches(':disabled')&&getComputedStyle(b).pointerEvents!=='none');
 const human=/VERIFICA QUE ERES HUMANO|NO SOY UN ROBOT|VERIFICA QUE NO ERES UN ROBOT|COMPLETA EL CAPTCHA/.test(normal);
 // SUNARP only observes the public search button. Even when enabled, pressing
 // it is the operator's action. The result observer continues in the same tab.
 if(k==='sunarp')return {state:willing.length===1?'sunarpReady':'verification'};
 if(human)return {state:'manual'};
 if(willing.length!==1){
    return {state:'pending'};
 }
 const b=willing[0];
 if(box.form&&b.form&&box.form!==b.form)return {state:'review'};
 if(window.__joshRequested===id)return {state:'waiting'};
 // Record the one permitted submit in the service worker before navigation.
 if(!await claim()||window.__joshRequested===id)return {state:'waiting'};
 if(k==='soat'&&!box.value.trim())return {state:'unretained'};
 if(!visible(b)||b.disabled||b.matches(':disabled')||b.getAttribute('aria-disabled')==='true'||
    !isSearch(b)||!visible(box)||clean(box.value)!==id)return {state:'review'};
 window.__joshRequested=id;
 if(k==='soat')plateForm.autoSent=true;
 b.click();
 return {state:'submit'};
}

 const vehicleIds={serie:'Input_Chasis',anio:'Input_Annio',asientos:'Input_NroAsientos',clase:'b10-DropdownSelect',marca:'b11-DropdownSelect',uso:'b12-DropdownSelect',modelo:'b13-DropdownSelect',zona:'b14-DropdownSelect'};
 const names={serie:'chasis',anio:'año',asientos:'asientos',clase:'clase',marca:'marca',uso:'uso',modelo:'modelo',zona:'zona'};
 const labels={serie:/CHASIS|SERIE/,anio:/\bANO\b|ANNIO/,asientos:/ASIENTOS/,clase:/CLASE/,marca:/MARCA/,uso:/\bUSO\b/,modelo:/\bMODELO\b(?!.*VERSION)/,zona:/ZONA DE CIRCULACION/};
 const changes=new Map();
 let opened=false, saved=false, stable='', editing=false;
 function fieldFor(k,root){
   const within=e=>!root||root.contains(e);
   const direct=only(all('[id$="-'+vehicleIds[k]+'"]').filter(within));
   return direct||only(all('input,select').filter(e=>within(e)&&labels[k].test(label(e))&&!/VERSION|ESPECIFICO/.test(label(e))));
 }
 const valueOf=e=>norm(e?.selectedOptions?.[0]?.textContent??e?.value);
 const equal=(k,a,b)=>['serie','anio','asientos'].includes(k)?clean(a)===clean(b):norm(a)===norm(b);
 async function reconcile(plan,plateField){
   const dialogs=all('[role=dialog],dialog[open],.popup-dialog,.osui-popup').filter(e=>/ACTUALIZAR DATOS|DATOS DEL VEHICULO/.test(norm(e.innerText)));
   const root=only(dialogs.filter(d=>!dialogs.some(x=>x!==d&&d.contains(x))));
   if(dialogs.length&&!root)return false;
   const expected=plan.fields;
   const ready=async()=>await active()&&plateField.isConnected&&plateField.value===plan.plate&&!norm(document.body.innerText).includes('UN MOMENTO, POR FAVOR');
   const keys=['serie','anio','asientos','clase','marca','modelo','uso','zona'];
   const fields=keys.map(k=>[k,fieldFor(k,root)]);
   const differs=fields.filter(([k,e])=>e&&norm(expected[k])&&!equal(k,expected[k],valueOf(e)));
   const snapshot=JSON.stringify(fields.map(([k,e])=>[k,valueOf(e),!!e?.disabled,!!e?.readOnly]));
   if(stable!==snapshot){stable=snapshot;return false}
   if(differs.length){
     const [k,e]=differs[0];
     if(!opened&&!root){
       const link=only(all('a,button,[role=button]').filter(x=>norm(x.innerText)==='ACTUALIZAR DATOS'&&!x.disabled&&x.getAttribute('aria-disabled')!=='true'));
       if(link&&await ready()&&link.isConnected){
         opened=true;stable='';link.click();await notice('Actualizando '+differs.map(([key])=>names[key]).join(', ')+'.');return false
       }
     }
     const target=String(expected[k]).trim();
     if(e.disabled||e.readOnly||saved||(changes.get(k)||0)>=2){
       await notice('La Positiva no confirmó el cambio de '+names[k]+'. Revisa ese campo.',true);return false
     }
     if(!await ready()||!e.isConnected||e.disabled||e.readOnly)return false;
     if(e.options){
       const option=only([...e.options].filter(o=>!o.disabled&&norm(o.textContent)===norm(target)));
       if(!option){await notice('Falta una opción exacta para '+names[k]+'.',true);return false}
       e.value=option.value
     }else if(e instanceof HTMLInputElement&&['text','number','tel','search'].includes(e.type)){
       e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,target)
     }else{await notice('Revisa el control de '+names[k]+'.',true);return false}
     changes.set(k,(changes.get(k)||0)+1);editing=true;stable='';
     e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));e.blur?.();
     await notice('Verificando '+names[k]+' en La Positiva.');return false
   }
   if(opened&&editing&&!saved&&fields.some(([key,el])=>el&&changes.has(key))){
     const save=only(all('button,[role=button]').filter(e=>(!root||root.contains(e))&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&
       (['GUARDAR DATOS DEL VEHICULO','GUARDAR DATOS','GUARDAR CAMBIOS'].includes(norm(e.innerText))||(root&&['GUARDAR','ACTUALIZAR'].includes(norm(e.innerText))))));
     if(save&&await ready()&&save.isConnected){
       saved=true;stable='';save.click();await notice('Comprobando los datos guardados.');return false
     }
   }
   if(root){await notice('Comprueba el formulario de actualización del vehículo.',true);return false}
   for(const [k,e] of fields){
     if(!e||!valueOf(e)||/^(SELECC|ELIGE)/.test(valueOf(e))||e.validity?.valid===false){
       await notice('Falta verificar '+names[k]+'.',true);return false
     }
   }
   return true
 }

 let manual=!!job.manual,submitted=!!job.submitted,prompt='',started=Date.now(),stage='',sentAt=0;
 const notice=async (p,needsUser=false)=>{
    if(p!==prompt){prompt=p;await send({progress:p,needsUser})}
 };
 const claim=()=>chrome.runtime.sendMessage({action:'submitted',id});
 try{
  while(Date.now()<deadline){
   if(!await active())return;
   if(key==='broker'){
    if(location.pathname.toLowerCase().includes('sso_login')){
      if(!manual) {manual=true;await send({manual:true,progress:'Inicia sesión en La Positiva y abre Colocación de Seguros.'})}
      await wait(1500);continue
    }
    const t=document.body.innerText,n=norm(t);
    if(n.includes('PRECIO DE SOAT')&&n.includes('PRECIO A PAGAR')&&n.includes('DESCARGAR COTIZACION')){
      const a=t.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
      const i=a.findIndex(x=>/^PLACA\s*:/.test(norm(x)));
      const end=a.findIndex(x=>/^ELIGE EL PAGO|^FORMA DE PAGO/.test(norm(x)));
      if(i<0){await notice('No se identificó la placa en Venta. Importa el texto de la cotización.');await wait(1400);continue}
      const visible=a.slice(i,end>i?end:undefined).join('\n').slice(0,7000);
      const dates=all('input').filter(e=>['text','tel','date'].includes(e.type)).filter(e=>/^\d\d\s*\/\s*\d\d\s*\/\s*\d{4}$/.test(e.value)).map(e=>e.value.replace(/\s/g,''));
      const options=all('select').map(e=>norm(e.selectedOptions?.[0]?.textContent));
      const payment=only(options.filter(x=>['EFECTIVO','CANALES DIGITALES'].includes(x)));
      const via=only(options.filter(x=>['MENSAJE DE TEXTO','CORREO ELECTRONICO','WHATSAPP'].includes(x)));
      const chosen=(payment?'\nForma de pago: '+payment:'')+(via&&payment==='CANALES DIGITALES'?'\nEnviar link por: '+via:'');
      const pair=dates.length===2&&/INICIO DE VIGENCIA/.test(n)&&/FIN DE VIGENCIA/.test(n)?'\nInicio de vigencia: '+dates[0]+'\nFin de vigencia: '+dates[1]:'';
      const accepted=await send({text:visible+pair+chosen});
      if(accepted!==true||location.pathname!=='/ColocacionSeguros/SOATIndividualPlacement'||document.body.innerText!==t)return;
      const next=button(['NUEVA COTIZACION']);
      if(!next)return;
      next.click();
      for(let attempt=0;attempt<20;attempt++){
        await wait(250);
        const dialog=norm(document.body.innerText);
        if(!dialog.includes('CANCELAR PROCESO'))continue;
        if(!dialog.includes('ESTAS SEGURO QUE DESEAS CANCELAR TU PROCESO ACTUAL')||!dialog.includes('PERDERAS TU PROGRESO'))return;
        button(['CONFIRMAR'])?.click();return
      }
      return
    }
    const plan=job.plan,path=location.pathname;
    if(!plan||clean(plan.plate)!==placa||!plan.fields?.serie){await send({error:'Falta el plan de cotización de JOSH.'});return}
    const busy=n.includes('UN MOMENTO, POR FAVOR');
    const press=async(i,label)=>{
      if(plan.steps[i]!==label||stage==='clicked'+i||busy)return;
      const b=button([label]);
      if(b&&await active()&&b.isConnected&&!b.disabled&&norm(b.innerText)===label){
        stage='clicked'+i;b.click()
      }
    };
    if(path==='/ColocacionSeguros/IndividualSoatSales'){
      await press(0,'VENDER SOAT INDIVIDUAL')
    }else if(path!=='/ColocacionSeguros/SOATIndividualPlacement'){
      await notice('Abre Autogestión → Autoseg → Colocación de Seguros.',true)
    }else if(!busy&&!n.includes('PRECIO DE SOAT')){
      const plateField=only(all('input[id$="-Input_Search"]'))||(opened&&only([...document.querySelectorAll('input[id$="-Input_Search"]')].filter(e=>e.value===plan.plate)));
      const search=async(field,value,i)=>{
        if(!field||field.disabled||stage==='clicked'+i)return;
        if(field.value&&field.value!==value){await notice('Hay otro valor escrito. Revisa el campo.',true);return}
        if(!field.value){fill(field,value);return}
        if(field.value===value)await press(i,'BUSCAR')
      };
      if(n.includes('COTIZACIONES EXISTENTES')){
        if(plateField?.value===plan.plate)await press(2,'NUEVO')
      }else if(opened&&plateField?.value===plan.plate&&stage!=='clicked3'&&n.includes('ACTUALIZAR DATOS')&&!n.includes('DATOS DEL CONTRATANTE')){
        if(await reconcile(plan,plateField))await press(3,'CONTINUAR')
      }else if(n.includes('INGRESA LA PLACA')&&plateField){
        if(!n.includes('DATOS DEL VEHICULO')){
          if(stage!=='clicked2')await search(plateField,plan.plate,1)
        }else if(plateField.value===plan.plate&&stage!=='clicked3'){
          if(await reconcile(plan,plateField))await press(3,'CONTINUAR')
        }
      }else if(n.includes('DATOS DEL CONTRATANTE')&&stage!=='clicked5'){
        const docs=[...n.matchAll(/\bDNI\s*:\s*(\d{8})\b/g)].map(m=>m[1]);
        if(docs.length===1&&docs[0]===dni&&n.includes('UN CONTRATANTE ENCONTRADO'))await press(5,'CONTINUAR');
        else if(stage==='clicked4'||docs.length>1)await notice('Verifica que haya un único contratante con el DNI solicitado.',true);
        else await search(only(inputs().filter(e=>norm(e.placeholder)==='INGRESAR DATOS')),dni,4)
      }
    }
    await wait(900);continue
   }

   const answer=await portal(key,key==='dni'?dni:placa,submitted,manual,claim);
   if(!answer){await wait(700);continue}
   const elapsed=Date.now()-started;
   switch(answer.state){
     case 'text':await send({text:answer.value});return;
     case 'image':await send({img:answer.value});return;
     case 'denied':await send({error:'La Positiva denegó la consulta de vigencia. Reintenta después.'});return;
     case 'empty':await send({code:'empty',error:'No hubo resultados en el portal.'});return;
     case 'invalid':await send({code:'empty',error:'La Positiva rechazó el formato de la placa. Revisa el dato.'});return;
     case 'blockedImage':await send({code:'cancel',error:'El navegador no permitió leer la ficha. Puedes importar una captura de SUNARP.'});return;
     case 'readingUsage':await notice('Leyendo vigencia y uso del vehículo.');break;
     case 'reading':await notice('Esperando que se cargue la imagen del vehículo…');break;
     case 'filled':await notice(key==='dni'?'DNI completado.':'Placa completada.');break;
     case 'entering':await notice('Ingresando la placa en La Positiva…');break;
     case 'recovering':await notice('La Positiva borró el campo. Volviendo a escribir la placa…');break;
     case 'checking':await notice('Comprobando la placa antes de consultar…');break;
     case 'accepted':await notice('Condiciones de la consulta aceptadas.');break;
     case 'verification':
       await notice('En SUNARP, completa la verificación y pulsa «Realizar búsqueda».',true);break;
     case 'sunarpReady':await notice('SUNARP está listo. Pulsa «Realizar búsqueda» y JOSH leerá la ficha.',true);break;
     case 'rejectedBlank':
       if(plateForm.user||!await chrome.runtime.sendMessage({action:'rejectedBlank',id})){
         await send({code:'empty',error:'La Positiva no retuvo la placa. Reintenta el SOAT desde JOSH.'});return
       }
       plateForm.recovered=true;plateForm.autoSent=false;plateForm.writes=1;
       plateForm.stable=plateForm.invalid=0;plateForm.blankSince=null;
       submitted=false;sentAt=0;window.__joshRequested='';
       await notice('La Positiva rechazó el campo vacío. Recuperando la placa…');break;
     case 'unretained':
       await send({code:'empty',error:'La Positiva no retuvo la placa. Reintenta el SOAT desde JOSH.'});return;
     case 'manual':await notice('Completa la verificación en la página. La consulta seguirá automáticamente.',true);break;
     case 'termsReview':await notice('Revisa el aviso de La Positiva en su pestaña.',true);break;
     case 'review':{
       const hint=key==='soat'?'La placa fue editada. Revisa el dato en La Positiva.':'Revisa el dato y pulsa el botón de búsqueda del portal.';
       if(prompt!==hint){manual=true;prompt=hint;await send({manual:true,progress:hint})}
       break;
     }
     case 'submit':case 'waiting':
       submitted=true;if(!sentAt)sentAt=Date.now();
       if(key==='soat'&&Date.now()-sentAt>60000){await send({code:'cancel',error:'La Positiva no respondió en un minuto. Reintenta solo el SOAT.'});return}
       if(key==='soat'&&Date.now()-sentAt>18000)await notice('La Positiva está demorando en responder…');
       else if(Date.now()-sentAt>28000)await notice('Sigo esperando el resultado. Revisa si la web solicita una verificación.',true);
       else await notice(key==='sunarp'?'Esperando la imagen de SUNARP…':'Esperando el resultado…');
       break;
     default:
       if(key==='soat'&&elapsed>60000){await send({code:'cancel',error:'No se pudo cargar el formulario. Reintenta solo el SOAT.'});return}
       if(elapsed>17000)await notice(key==='soat'?'Cargando el formulario de La Positiva…':'Esperando el formulario. Completa cualquier verificación que aparezca.',key!=='soat')
   }
   await wait(submitted?850:650);
  }
  await send({code:'cancel',error:'Se agotó la espera. Reintenta esta fuente.'})
 }catch{await send({error:'No se pudo leer el resultado. Revisa la pestaña o importa la ficha.'}).catch(()=>{})}
})().catch(()=>{});
