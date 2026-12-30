import {vehicle,plate,ocrVehicle,norm,clean,certificate,elDni,parseSoat} from './core.mjs';
let worker,seq=0;
const pending=new Map();
export function stopOCR(){
 worker?.terminate();worker=null;
 for(const r of pending.values()){clearTimeout(r.timer);r.reject(Error('Lectura detenida.'))}
 pending.clear()
}
async function recognize(c,lang='spa',psm=6,field=''){
 if(!worker){
  worker=new Worker('/ocr.js');
  worker.onerror=stopOCR;
  worker.onmessage=({data})=>{
   const r=pending.get(data.id);if(!r)return;
   pending.delete(data.id);clearTimeout(r.timer);
   if(data.error)r.reject(Error(data.error));else r.resolve(data)
  }
 }
 let png=await (await c.convertToBlob({type:'image/png'})).arrayBuffer();
 return new Promise((resolve,reject)=>{
   const id=++seq,timer=setTimeout(stopOCR,55000);
   pending.set(id,{resolve,reject,timer});
   worker.postMessage({id,lang,psm,field,png},[png])
 })
}
export function raster(img,x,y,w,h,scale,make=(w,h)=>new OffscreenCanvas(w,h),contrast=true){
 const canvas=make(Math.round(w*scale),Math.round(h*scale));
 const g=canvas.getContext('2d',{willReadFrequently:true});
 g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);
 g.drawImage(img,x,y,w,h,0,0,canvas.width,canvas.height);
 if(contrast){
  const data=g.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<data.data.length;i+=4){
   const px=(data.data[i]*.3+data.data[i+1]*.59+data.data[i+2]*.11-65)*2.6;
   data.data[i]=data.data[i+1]=data.data[i+2]=px
  }g.putImageData(data,0,0)
 }
 return canvas
}
// Only image readings enter these rules. Typed identifiers and text from APIs
// keep strict equality. Folding O and 0 is never by itself a match.
const folded=s=>clean(s).replace(/O/g,'0');
const sameShape=(x,y)=>!!x&&!!y&&folded(x)===folded(y);

// Use projections on the dark part of the line, excluding the pale watermark.
// If components touch, split or overlap printed labels, withhold the shape vote.
export function glyphs(canvas,raw){
 const {width:w,height:h}=canvas;
 const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
 const spans=[];let start=-1,top=h,base=-1;
 for(let x=0;x<=w;x++){
  let n=0,t=h,b=-1;
  if(x<w)for(let y=0;y<h;y++){
   if(pixels[4*(y*w+x)]<135){n++;t=Math.min(t,y);b=y}
  }
  if(n>=Math.max(1,h*.016)){
   if(start<0)start=x;
   top=Math.min(top,t);base=Math.max(base,b)
  }else if(start>=0){
   if(base-top+1>h*.38)spans.push((x-start)/(base-top+1));
   start=-1;top=h;base=-1
  }
 }
 if(spans.length!==raw.length)return '';
 const digits=spans.filter((_,i)=>/[2345689]/.test(raw[i])).sort((a,b)=>a-b);
 const typical=digits.length>=2?digits[Math.floor(digits.length/2)]:.68;
 return [...raw].map((ch,i)=>{
  if(!/[O0]/.test(ch))return ch;
  const r=spans[i];
  if(r>=.43&&r<=.74&&r<=typical+.085)return '0';
  if(r>=.785&&r<=1.13&&r>=typical+.10)return 'O';
  return '?'
 }).join('')
}

export function verifyPlateRows(expected,scans){
 const choices=scans.map(({text,shape})=>{
   if(!sameShape(text,expected))return '';
   if(!shape||shape.includes('?'))return text;
   return sameShape(shape,text)?shape:''
 });
 if(choices.length!==2||!choices[0]||choices[0]!==choices[1])return 'unknown';
 return choices[0]===expected?'confirmed':'different'
}

function restorePlate(text,p,proof){
 if(proof!=='confirmed')return text;
 return text.split(/\r?\n/).map(line=>{
   const s=norm(line);
   const pair=s.match(/^((?:N[°ºO0.R]*\s*)?PLACA(?: VIGENTE)?[ :.=]+)([A-Z0-9 -]{6,8})$/);
   if(pair&&sameShape(pair[2],p))return pair[1]+p;
   return line
 }).join('\n')
}

export function ocrWords(row,catalog={}){
 const r={...row};
 const lexicon=(field,items)=>{
   const word=r[field];if(!word||!/[O0]/.test(word))return;
   const candidates=[...new Set(items.map(clean).filter(v=>sameShape(v,word)))];
   if(candidates.length!==1)return;
   let pos=0;
   r[field]=word.replace(/[A-Z0-9]/g,ch=>{
     const next=candidates[0][pos++];return /[O0]/.test(ch)?next:ch
   })
 };
 lexicon('marca',catalog.marcas||[]);
 if(r.marca&&/[O0]/.test(r.modelo||'')){
   const prefix='modelo|'+clean(r.marca)+' ';
   lexicon('modelo',Object.keys(catalog.tabla||{}).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length)))
 }
 lexicon('situacion',['EN CIRCULACION','FUERA DE CIRCULACION','RETIRADO','EN TRANSITO']);
 if(r.color)r.color=r.color.replace(/[A-Z0-9]+/g,word=>{
   const v=word.replace(/0/g,'O');
   return ['BLANCO','NEGRO','ROJO','AMARILLO','PLOMO','METALICO','DORADO','MARRON','MORADO','ANARANJADO','HUESO','TURQUESA'].includes(v)?v:word
 });
 return r
}

export function resolveVin(data,rows){
 const hint=data.revisionVin;
 if(!hint||/[IQ]/.test(hint.original)||!/^([A-HJ-NPR-Z0-9]){17}$/.test(hint.sugerido))return data;
 const changed=[...hint.original].flatMap((c,i)=>c==='O'?[i]:[]);
 // Both separate printed rows must agree with the proposed VIN. A restricted
 // OCR alphabet alone never counts as proof of a zero.
 if(!changed.length||rows.length!==2||!rows.every(row=>row.text===hint.sugerido&&row.quality>=35))return data;
 if(!changed.every(i=>rows.every(r=>r.shape?.[i]==='0')))return data;
 const {revisionVin,...valid}=data;
 return {...valid,serie:hint.sugerido,vinContrastado:true}
}
function table(text,p,record,proof){
 const a=text.split(/\n/).map(norm).filter(Boolean);
 // Require both independent plate rows and the expected field count before mapping fixed positions.
 if(a.length!==13)return {};
 if(proof==='confirmed'){
  for(const i of [0,7])if(sameShape(a[i],p))a[i]=p
 }
 if(plate(a[0])!==p||plate(a[7])!==p)return {};
 if(/^[12][0-9O]{3}$/.test(a[12]))a[12]=a[12].replace(/O/g,'0');
 const labels=['PLACA','SERIE','VIN','MOTOR','COLOR','MARCA','MODELO','PLACA VIGENTE','PLACA ANTERIOR','ESTADO','ANOTACIONES','SEDE','ANO DE MODELO'];
 const d=vehicle(a.map((v,i)=>labels[i]+': '+v).join('\n'),p,record);
 if((!d.serie&&!d.conflicto?.includes('serie'))||!d.anio||!d.modelo)return {};
 return d
}
export async function readSunarp(img,p,read=recognize,make,notify=()=>{},catalog={}){
 const ratio=img.width/540,typical=Math.abs(img.width/img.height-540/680)<.024;
 const picks=[],readings=[],record=values=>readings.push(...values);
 function crop(x,y,w,h,k){
  return raster(img,x*ratio,y*img.height/680,w*ratio,h*img.height/680,k/ratio,make)
 }
 let proof='unknown';
 const scanLine=async(index,field,z=4)=>{
   const line=crop(194,165+index*25,346,24,z);
   const result=await read(line,'eng',7,field),text=clean(result.text);
   return {text,shape:glyphs(line,text),quality:result.quality||0}
 };
 const vinLine=async(index,expected)=>{
   const first=await scanLine(index,'vin');
   if(first.text!==expected||first.quality>=35)return first;
   // Tesseract can report confidence zero where its preferred letter is excluded.
   // Check the unrestricted alphanumeric line at a different scale as well.
   const extra=await scanLine(index,'plate',3);
   if(extra.quality>=55&&extra.shape===expected&&sameShape(extra.text,expected)&&first.shape===expected)
     return {...first,quality:extra.quality};
   return first
 };
 const accepted=text=>vehicle(restorePlate(text,p,proof).replace(/^(AN[O0](?: DE)?(?: MODELO)?[ :]+)([12][0-9O]{3})$/gmi,(_,k,v)=>k+v.replace(/O/gi,'0')),p,record);
 const merge=()=>ocrVehicle(picks.map(row=>ocrWords(row,catalog)),readings);
 if(typical){
   if(/[O0]/.test(p)){
     notify('Contrastando las dos filas de placa…');
     proof=verifyPlateRows(p,[await scanLine(0,'plate'),await scanLine(7,'plate')]);
     if(proof==='different')throw Error('La placa de la imagen difiere en O o 0. Verifica la placa original.')
   }
   notify('Leyendo placa y serie…');
   for(const z of [2,3]){
    const res=await read(crop(194,164,346,325,z),'eng',6);
    try{picks.push(table(res.text,p,record,proof))}catch{}
   }
   notify('Contrastando la ficha…');
   const full=await read(crop(0,159,540,334,2),'spa',6);
   try{
    const d=accepted(full.text.replace(/^N[?*'°º]\s*/gm,'N '));
    picks.push(d)
   }catch{}
   if(picks.some(r=>r.serie)&&picks.filter(r=>r.marca).length<2){
    // Read the entire row group in another language. Do not guess a replacement glyph.
    notify('Revisando la marca…');
    const zoom=await read(crop(0,159,540,334,4),'eng',6);
    try{
      const check=vehicle(zoom.text.replace(/^N[?*'°º]\s*/gm,'N '),p);
      if(check.marca)picks.push({marca:check.marca})
    }catch{}
   }
   let d=merge();
   if(d.revisionVin&&d.revisionVin.original.includes('O')&&!readings.some(v=>/[IQ]/.test(v))){
      notify('Contrastando serie y VIN en dos líneas…');
      d=resolveVin(d,[await vinLine(1,d.revisionVin.sugerido),await vinLine(2,d.revisionVin.sugerido)])
   }
   if(d.serie||d.modelo||d.conflicto||d.revisionVin)return d;
 }
 const k=Math.min(2.5,2450/Math.max(img.width,img.height));
 for(const lang of ['spa','eng']){
  const res=await read(raster(img,0,0,img.width,img.height,k,make,lang==='eng'),lang,6);
  try{picks.push(accepted(res.text.replace(/^N[?*'°º]\s*/gm,'N ')))}catch{}
 }
 const result=merge();
 if(!Object.keys(result).length)throw Error('No se confirmó la placa en la imagen. Revisa la ficha.');
 return result
}
export async function pdfPage(file){
 const pdf=await import('./pdf.mjs');
 pdf.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.mjs',import.meta.url).href;
 const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true,isOffscreenCanvasSupported:false,enableXfa:false,disableAutoFetch:true,disableStream:true,stopAtErrors:true,maxImageSize:16000000,useWasm:false});
 try{
  const doc=await task.promise,page=await doc.getPage(1);
  const {items}=await page.getTextContent();
  const text=items.map(x=>x.str?.trim()).filter(Boolean).join('\n');
  if(text.length>55)return {text};
  const view=page.getViewport({scale:1}),s=Math.min(3,2200/Math.max(view.width,view.height));
  const viewport=page.getViewport({scale:s}),image=new OffscreenCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
  await page.render({canvasContext:image.getContext('2d'),viewport}).promise;
  return {image}
 }finally{await task.destroy()}
}
export async function loadFile(file,key,p,doc,notify=()=>{},catalog={}){
 if(file.size>20000000)throw Error('Máximo 20 MB por archivo.');
 let image,text;
 if(file.type==='application/pdf'||/\.pdf$/i.test(file.name||''))({text,image}=await pdfPage(file));
 else image=await createImageBitmap(file);
 try{
  if(image){
   if(!image.width||image.width*image.height>32000000)throw Error('La imagen es demasiado grande.');
   if(key==='sunarp')return await readSunarp(image,p,recognize,undefined,notify,catalog);
   const z=Math.min(2.2,2350/Math.max(image.width,image.height));
   text=(await recognize(raster(image,0,0,image.width,image.height,z,undefined,false))).text
  }
  if(key==='archive')return certificate(text);
  if(key==='sunarp')return vehicle(text,p);
  if(key==='dni')return elDni(text,doc);
  if(key==='soat')return parseSoat(text,p);
  return text
 }finally{image?.close?.()}
}
