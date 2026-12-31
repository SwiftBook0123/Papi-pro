import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {brokerData} from '../web/core.mjs';
const source=fs.readFileSync('Conector/forms.js','utf8');
async function run(wrong=false,existing=true,accepted=false){
 let time=0,step=0,clicks=[],events=[];
 const job={id:'x',key:'broker',placa:'A1B123',dni:'01234567',deadline:18000,plan:{plate:'A1B-123',fields:{serie:'12345678901234567'},steps:['VENDER SOAT INDIVIDUAL','BUSCAR','NUEVO','CONTINUAR','BUSCAR','CONTINUAR']}};
 class Input{get value(){return this.v||''}set value(v){this.v=v}focus(){}blur(){}dispatchEvent(){}getClientRects(){return [1]}}
 const plate=new Input(),location={pathname:'/ColocacionSeguros/IndividualSoatSales'};
 const texts=['Bandeja','Ingresa la placa','Ingresa la placa Cotizaciones existentes','Ingresa la placa Datos del vehículo','Datos del contratante Un contratante encontrado DNI: 01234567','Placa: A1B-123\nPrecio de SOAT\nPrecio a pagar S/ 170.00\nDescargar cotización\nDNI: 01234567\nANA PRUEBA'];
 texts.push('Cancelar proceso ¿Estás seguro que deseas cancelar tu proceso actual? Si cancelas ahora, perderás tu progreso.');const document={body:{get innerText(){return texts[step]}},querySelectorAll(q){
 if(q.startsWith('button'))return [[ 'VENDER SOAT INDIVIDUAL','BUSCAR','NUEVO','CONTINUAR','CONTINUAR','NUEVA COTIZACION','CONFIRMAR'][step]].map(innerText=>({innerText,isConnected:true,getClientRects:()=>[1],getAttribute:()=>null,click(){clicks.push(innerText);location.pathname='/ColocacionSeguros/SOATIndividualPlacement';step+=step===1&&!existing?2:1}}));
 if(q.includes('Input_Search'))return [plate];
 if(q.startsWith('[id'))return [Object.assign(new Input(),{value:q.includes('Chasis')&&!wrong?job.plan.fields.serie:'otro'})];
 return []}};
 await vm.runInNewContext(source,{document,location,HTMLInputElement:Input,Event:class{},getComputedStyle:()=>({}),Date:{now:()=>time},setTimeout:(f,n)=>{time+=n;f()},chrome:{runtime:{sendMessage:async m=>m.action==='job'?job:(events.push(m),accepted)}}});
 return {clicks,events}
}
for(const existing of [true,false])test('Cotización con aviso '+existing,async()=>{
 const {clicks,events}=await run(false,existing);
 assert.deepEqual(clicks,['VENDER SOAT INDIVIDUAL','BUSCAR',...(existing?['NUEVO']:[]),'CONTINUAR','CONTINUAR']);
 assert.equal(brokerData(events.at(-1).text,'A1B123','01234567','ANA PRUEBA').amount,'S/ 170.00')
});
test('Bloquea serie distinta',async()=>assert.deepEqual((await run(true)).clicks,['VENDER SOAT INDIVIDUAL','BUSCAR','NUEVO']));

test('Con precio aceptado deja la cotización abierta',async()=>assert.deepEqual((await run(false,true,true)).clicks,['VENDER SOAT INDIVIDUAL','BUSCAR','NUEVO','CONTINUAR','CONTINUAR']));

async function editVehicle(mode){
 let time=0,editing=false,log=[];
 class Input{
   constructor(v){this.v=v;this.type='text';this.isConnected=true}
   get value(){return this.v}set value(x){this.v=x}
   get disabled(){return !editing}getClientRects(){return [1]}
   focus(){}blur(){}dispatchEvent(e){if(e.type==='change'){log.push(this.v);if(mode==='reject')this.v='2017'}}
 }
 const mk=()=>({isConnected:true,getAttribute:()=>null,getClientRects:()=>[1]});
 const plate=new Input('A1B-123'),year=new Input('2017'),brand=new Input('old'),vin=new Input('12345678901234567');
 brand.options=[{value:'old',textContent:'AAA'},{value:'new',textContent:'BBB'}];
 if(mode==='ambiguous')brand.options.push({value:'other',textContent:'BBB'});
 Object.defineProperty(brand,'selectedOptions',{get:()=>brand.options.filter(x=>x.value===brand.value)});
 const job={key:'broker',id:'job',deadline:24000,placa:'A1B123',plan:{plate:plate.value,fields:{serie:vin.value,anio:'2019',marca:'BBB'},steps:['','','','CONTINUAR']}};
 const doc={body:{innerText:'Ingresa la placa Datos del vehículo'},querySelectorAll(q){
   if(q.startsWith('a,'))return [{...mk(),innerText:'Actualizar Datos',click(){log.push('abrir');editing=true}}];
   if(q.startsWith('button'))return ['Continuar','Registrar',...(editing?['Guardar cambios']:[])].map(innerText=>({...mk(),innerText,click(){log.push(innerText);if(innerText==='Guardar cambios')editing=false;else time=30000}}));
   if(q.includes('[id'))return [q.includes('Search')?plate:q.includes('Chasis')?vin:q.includes('Annio')?year:q.includes('b11-Dropdown')?brand:new Input('OTRO')];
   return []
 }};
 await vm.runInNewContext(source,{document:doc,location:{pathname:'/ColocacionSeguros/SOATIndividualPlacement'},HTMLInputElement:Input,Event:class{constructor(type){this.type=type}},Date:{now:()=>time},setTimeout:(f,n)=>{time+=n;f()},getComputedStyle:()=>({}),chrome:{runtime:{sendMessage:async m=>m.action==='job'?job:true}}});
 return log
}
test('Actualiza año y marca, guarda y vuelve a verificar',async()=>assert.deepEqual(await editVehicle(),['abrir','2019','new','Guardar cambios','Continuar']));
test('No elige duplicados',async()=>assert.deepEqual(await editVehicle('ambiguous'),['abrir','2019']));
test('Limita los reintentos si el portal rechaza el cambio',async()=>assert.deepEqual(await editVehicle('reject'),['abrir','2019','2019']));
test('Cierra solo fuentes del caso, excepto pestañas reutilizadas y corredores',async()=>{
 const removed=[],records={};
 for(const [tab,key,caseId] of [[10,'dni','a'],[11,'sunarp','a'],[12,'broker','a'],[13,'dni','b'],[14,'soat','a']])records['source:'+tab]={localID:1,key,caseId};
 const listen={addListener(){}};
 const chrome={runtime:{onMessage:listen},storage:{session:{get:async()=>records,remove:async()=>{}}},tabs:{onCreated:listen,onRemoved:listen,remove:async tab=>removed.push(tab),sendMessage:async tab=>({10:'https://eldni.com/pe/buscar-datos-por-dni',11:'https://consultavehicular.sunarp.gob.pe/consulta-vehicular/inicio',14:'https://example.com/'})[tab]}};
 await vm.runInNewContext(fs.readFileSync('Conector/worker.js','utf8')+'\ncloseSources(1,"a")',{chrome,URL});
 assert.deepEqual(removed.sort(),[10,11])
})

import {parseSoat} from '../web/core.mjs';
test('Uso explícito, sin mezclar dos resultados',()=>{
 const t='A1B-123\nClase: CAMIÓN BARANDA\nUso del vehículo: Carga\nTu SOAT venció el 01/01/2025';
 assert.equal(parseSoat(t,'A1B123').uso,'CARGA');
 assert.throws(()=>parseSoat(t+'\nUso: Particular','A1B123'));
 assert.equal(parseSoat('A1B123\nMOTOCICLETA\nPARTICULAR\nTu SOAT vence el\n30/04/2099','A1B123').uso,'PARTICULAR')
});
test('Vigencia: completa la placa, consulta una vez y abre el detalle sin pulsar Comprar',async()=>{
 let now=0,clicks=[],events=[],loaded=false,expanded=false;
 const job={id:'demo',key:'soat',placa:'A1B123',deadline:30000};
 class E {
   constructor(text){this.innerText=text;this.isConnected=true;this.type='text';this.id='Input_Placa'}
   get value(){return this.v||''}set value(v){this.v=v}
   getClientRects(){return [1]}getAttribute(){return null}matches(){return false}closest(){return null}
   click(){clicks.push(this.innerText);if(this===go)loaded=true;if(this===more)expanded=true}
   dispatchEvent(){return true} focus(){doc.activeElement=this}blur(){doc.activeElement=null}
 }
 const input=new E('placa'),go=new E('Consultar'),more=new E('Ver detalles'),sale=new E('Comprar');
 const doc={body:{get innerText(){return loaded?'A1B123\nTu SOAT vence el 01/01/2099\nVer detalles'+(expanded?'\nClase: CAMION\nTipo de uso: Carga':''):'Ingresa tu placa'}},addEventListener(){},querySelectorAll(q){
 if(q==='input')return [input];
 if(q.startsWith('button'))return loaded?[more,sale]:[go,sale];
 return []
 }};
 const Event=class{};
 await vm.runInNewContext(source,{location:new URL('https://comprar.lapositiva.com.pe/consulta_soat/'),document:doc,window:{},HTMLInputElement:E,InputEvent:Event,KeyboardEvent:Event,Event,getComputedStyle:()=>({}),Date:{now:()=>now},setTimeout:(f,n)=>{now+=n;f()},chrome:{runtime:{sendMessage:async m=>m.action==='job'?job:m.action==='submitted'?true:events.push(m)}}});
 assert.deepEqual(clicks,['placa','Consultar','Ver detalles']);
 assert.equal(parseSoat(events.at(-1).text,'A1B123').uso,'CARGA')
});

import {quoteFields} from '../web/core.mjs';
test('Autoriksha, ICA y zona solicitada',()=>{
 const plan={defaults:{autoriksha:true}};
 const f=quoteFields({asientos:'3'},{uso:'Particular'},plan,{uso:'Particular'});
 assert.deepEqual([f.clase,f.uso,f.asientos,f.zona],['Mototaxi','Urbano','4','ICA']);
 assert.equal(quoteFields({},null,plan,{zona:'LIMA'}).zona,'LIMA')
});
test('Las frecuencias solo completan los campos sin datos',()=>{
 const plan={defaults:{asientos:'5',uso:'Particular',clase:'Automovil'}};
 assert.equal(quoteFields({},null,plan,{}).asientos,'5');
 const f=quoteFields({asientos:'7'},{uso:'Taxi'},plan,{});
 assert.deepEqual([f.asientos,f.uso],['7','Taxi'])
});
