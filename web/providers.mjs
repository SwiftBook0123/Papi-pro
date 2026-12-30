// Keys exist only while the settings dialog is being edited. The server selects the provider.
export const vendors={llami:'LlamiAPI',json:'JSON.pe'};
export function balance(cfg,p){
 const a=cfg[p];
 if(!a.ready)return 'Sin configurar';
 if(a.empty)return 'Sin saldo suficiente';
 return Number.isInteger(a.balance)?a.balance+' cr. disponibles':'Clave configurada'
}
export const fallbackActive=cfg=>!!cfg.active&&cfg.active!==cfg.primary;
export function summary(cfg){
 const name=vendors[cfg.active];
 if(!name)return 'Sin saldo para la próxima consulta. Puedes usar la web.';
 const left=cfg[cfg.active]?.balance;
 return (fallbackActive(cfg)?vendors[cfg.primary]+' sin saldo. Respaldo activo · ':'Proveedor activo · ')+name+
 (Number.isInteger(left)?' · '+left+' cr. disponibles':'');
}
// Sequential: spend the first credit on the vehicle. If that empties the account,
// only the missing operation goes to the backup, never an already received result.
export async function runApis({keys,plate,config,request,isLive,update,settle,progress,reason,parse}){
 const revision=config.revision;
 let cfg=config,stopReason='';
 for(const k of ['sunarp','soat'].filter(k=>keys.includes(k))){
  if(!isLive())return;
  if(stopReason){settle(k,null,stopReason);continue}
  const seen=new Set();
  for(let tries=0;tries<2;tries++){
   if(!isLive())return;
   if(!cfg.active||seen.has(cfg.active)){
    settle(k,null,'Sin saldo disponible. Usa la web o revisa las claves.');break
   }
   progress(k,vendors[cfg.active]);
   try{
    const {status,payload}=await request(k==='soat'?'/soat':'/placa',revision+' '+plate);
    if(!isLive())return;
    const from=payload.provider||cfg.active;
    if(payload.config){
      if(payload.config.revision!==revision)throw Error('Configuración desactualizada. Recarga JOSH.');
      cfg=payload.config;update(cfg)
    }
    if(status===402&&payload.error==='sin_saldo'){
     seen.add(from);
     if(tries===0&&cfg.fallback&&cfg.active&&!seen.has(cfg.active)&&cfg[from]?.empty)continue;
     stopReason='Sin saldo disponible. Usa la web o revisa las claves.';
     settle(k,null,stopReason);break
    }
    if(status!==200){
     let why=(vendors[from]||'API')+' · '+reason(payload);
     if(!['vacio','parcial'].includes(payload.error))stopReason=why;
     settle(k,null,why);break
    }
    if(!vendors[from])throw Error('No se reconoció el proveedor de la ficha.');
    const value=parse(k,payload,plate);
    settle(k,value,'',vendors[from]);break
   }catch(error){
    if(!isLive())return;
    if(error.name==='TypeError')stopReason='Se interrumpió la consulta. Comprueba el servicio local.';
    settle(k,null,stopReason||error.message);break
   }
  }
 }
}
