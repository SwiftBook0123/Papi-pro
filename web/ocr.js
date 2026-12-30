/* Local OCR worker. Never sends a document to a server. */
const engines={};
async function openEngine(core, bytes,lang='spa') {
  const m=await core();
  m.FS.writeFile('/'+lang+'.traineddata',bytes);
  const api=new m.TessBaseAPI();
  if(api.Init(null,lang,1)!==0)throw Error('Falta el idioma del lector');
  api.SetVariable('preserve_interword_spaces','1');
  return (png,psm=6,field='')=>{
    m.FS.writeFile('/input',png);
    try {
      api.SetVariable('tessedit_pageseg_mode',String(psm));
      // Engines are reused. Never carry a line-specific alphabet into the next page.
      api.SetVariable('tessedit_char_whitelist',field==='vin'?'0123456789ABCDEFGHJKLMNPRSTUVWXYZ':
        field==='plate'?'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-':'');
      if(api.SetImageFile(1,0)===1)throw Error('Imagen no válida');
      api.Recognize(null);
      return {text:api.GetUTF8Text(),quality:api.MeanTextConf()};
    } finally {api.Clear();m.FS.unlink('/input')}
  }
}
if(typeof module!=='undefined')module.exports=openEngine;
else {
  importScripts('/ocr-core.js');
  self.onmessage=async({data})=>{
    try {
      const lang=data.lang==="eng"?"eng":"spa"; if(!engines[lang])engines[lang]=fetch('/'+lang+'.traineddata').then(r=>r.arrayBuffer()).then(b=>openEngine(TesseractCore,new Uint8Array(b),lang));
      const read=await engines[lang];
      self.postMessage({id:data.id,...read(new Uint8Array(data.png),data.psm,data.field)});
    } catch(e){self.postMessage({id:data.id,error:'No se pudo leer la imagen localmente.'})}
  }
}
