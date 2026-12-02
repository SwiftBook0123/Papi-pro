/* Motion runtime: oil-oil/oil-ui v0.34.10, MIT. See OIL-LICENSE.txt. Original source bundled for the Java server's single JS endpoint. */
const Motion=(()=>{
// motion-kit：界面动效里最常重复的五件事，零依赖、框架无关，基于浏览器原生 Web Animations。
// 复制到项目里直接 import；React、Vue、Svelte 里在挂载后的回调中调用即可。
//
//   import { feel, press, enter, exit, stagger, flip, morphClip, countTo, scrub } from "./motion-kit.js";
//
// 所有函数都遵守三条：开了「减少动态效果」时只保留透明度、不做位移和缩放；
// 新动画打断旧动画时从当前样子接着走，不跳回起点；返回的 Promise 在动画结束（或被打断）时完成。

// ---------- 手感 ----------

const SETTLE = 0.005;

/** 由 response（秒）和 bounce（0–0.9）算出 CSS linear() 曲线和时长，算法与 scripts/spring.mjs 一致。 */
function spring(response, bounce = 0) {
  const omega = (2 * Math.PI) / response;
  const zeta = 1 - bounce;
  const x = (t) => {
    if (zeta >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
  };
  let duration = 0;
  for (let t = 4; t >= 0; t -= 0.001) if (Math.abs(1 - x(t)) > SETTLE) { duration = t + 0.001; break; }
  const n = Math.min(40, Math.max(12, Math.round((duration * 1000) / 16)));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(i === n ? 1 : Number(x((duration * i) / n).toFixed(4)));
  return { easing: `linear(${pts.join(", ")})`, duration: Math.round(duration * 1000) };
}

/** 四种手感，和 spring.mjs --tokens 的预设相同；另有三条普通曲线。 */
const feel = {
  snap: spring(0.28, 0.12),
  glide: spring(0.42, 0),
  flow: spring(0.5, 0),
  pop: spring(0.32, 0.32),
  out: { easing: "cubic-bezier(0.23, 1, 0.32, 1)", duration: 200 },
  exit: { easing: "cubic-bezier(0.55, 0, 1, 0.45)", duration: 140 },
};

const pick = (f) => (typeof f === "string" ? feel[f] : f) || feel.glide;

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// 只保留透明度的关键帧：给「减少动态效果」用
const opacityOnly = (frames) => frames.map((f) => ("opacity" in f ? { opacity: f.opacity, offset: f.offset } : { offset: f.offset }));

/** 在元素上播放一段动画。打断同一元素上由 motion-kit 发起的动画，并从当前样子起步。 */
function play(el, frames, { feel: f = "glide", duration, delay = 0, fill = "both" } = {}) {
  const k = pick(f);
  let keyframes = frames;
  if (reduced()) keyframes = opacityOnly(frames);
  const previous = el.getAnimations().filter((a) => a.id === "motion-kit");
  const running = previous.filter((a) => a.playState === "running");
  if (running.length) {
    // 真正的打断：旧动画还在播。只接管旧动画正在动的属性，用当前画面作起点，避免跳回；
    // 旧动画不碰的属性保留新动画自己的起点（例如按下缩放不应改掉裁切形变的起点）
    const busy = new Set(running.flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))));
    const cs = getComputedStyle(el);
    const first = { ...keyframes[0] };
    for (const key of Object.keys(keyframes[keyframes.length - 1])) if (key !== "offset" && key !== "easing" && busy.has(key)) first[key] = cs[key];
    keyframes = [first, ...keyframes.slice(1)];
  }
  // 已经播完、停在最后一帧的旧动画一并清掉，不让它们叠在元素上
  previous.forEach((a) => a.cancel());
  const anim = el.animate(keyframes, { duration: duration ?? k.duration, easing: k.easing, delay, fill });
  anim.id = "motion-kit";
  return anim.finished.catch(() => {}).then(() => anim);
}

// ---------- 1. 按下反馈 ----------

/** 按下立刻缩到 scale，松开用 snap 弹回。键盘空格与回车同样生效。返回解除函数。 */
function press(el, { scale = 0.97 } = {}) {
  const down = () => play(el, [{ transform: "scale(1)" }, { transform: `scale(${scale})` }], { feel: "out", duration: 90 });
  const up = () => play(el, [{ transform: `scale(${scale})` }, { transform: "scale(1)" }], { feel: "snap" });
  const key = (e) => { if (e.key === " " || e.key === "Enter") (e.type === "keydown" ? down : up)(); };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointerleave", up);
  el.addEventListener("keydown", key);
  el.addEventListener("keyup", key);
  return () => {
    el.removeEventListener("pointerdown", down); el.removeEventListener("pointerup", up);
    el.removeEventListener("pointerleave", up); el.removeEventListener("keydown", key); el.removeEventListener("keyup", key);
  };
}

// ---------- 2. 进场与离场 ----------

const offsetFrom = (from, distance) => ({ up: `0 ${distance}px`, down: `0 ${-distance}px`, left: `${distance}px 0`, right: `${-distance}px 0` })[from] || "0 0";

/** 进场：从 from 方向 distance 像素、scale 倍、透明，到位。弹层用 origin 指向触发它的位置。 */
function enter(el, { from = "up", distance = 10, scale = 1, feel: f = "glide", delay = 0, origin } = {}) {
  if (origin) el.style.transformOrigin = origin;
  el.hidden = false;
  return play(el, [
    { opacity: 0, translate: offsetFrom(from, distance), scale: String(scale) },
    { opacity: 1, translate: "0 0", scale: "1" },
  ], { feel: f, delay });
}

/** 离场：时长约为进场的 65%，用加速曲线；结束后设 hidden（remove: true 时直接移除）。 */
async function exit(el, { to = "down", distance = 6, scale = 1, feel: f = "glide", remove = false } = {}) {
  const d = Math.round(pick(f).duration * 0.65);
  const anim = await play(el, [
    { opacity: 1, translate: "0 0", scale: "1" },
    { opacity: 0, translate: offsetFrom(to === "down" ? "down" : to, -distance), scale: String(scale) },
  ], { feel: "exit", duration: Math.min(d, 260) });
  if (anim.playState === "finished") remove ? el.remove() : (el.hidden = true);
  return anim;
}

// ---------- 3. 错峰出场 ----------

/** 一组元素依次进场；总时长不超过 maxTotal（默认 800ms），超出时自动压缩间隔。 */
function stagger(els, { gap = 60, maxTotal = 800, ...opts } = {}) {
  const list = [...els];
  const dur = pick(opts.feel || "glide").duration;
  const step = list.length > 1 ? Math.min(gap, Math.max(0, (maxTotal - dur) / (list.length - 1))) : 0;
  return Promise.all(list.map((el, i) => enter(el, { ...opts, delay: (opts.delay || 0) + Math.round(i * step) })));
}

// ---------- 4. 共享元素（一镜到底的最小单位） ----------

const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

/**
 * 让 el 从 first 的位置和大小，变到它现在的位置和大小（FLIP）。
 * 用法：const first = measure(el); 改变布局（换容器、展开、换页内视图）；await flip(el, first);
 * first 也可以是另一个元素（例如列表里的缩略图），用来做「缩略图长成详情」。
 */
function measure(el) { return { ...rectOf(el), radius: getComputedStyle(el).borderRadius }; }

function flip(el, first, { feel: f = "glide", radius = true } = {}) {
  const a = first instanceof Element ? measure(first) : first;
  const b = measure(el);
  if (!b.w || !b.h) return Promise.resolve();
  const dx = a.x - b.x, dy = a.y - b.y, sx = a.w / b.w, sy = a.h / b.h;
  const frames = [
    { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, ...(radius ? { borderRadius: a.radius } : {}) },
    { transformOrigin: "0 0", transform: "none", ...(radius ? { borderRadius: b.radius } : {}) },
  ];
  if (reduced()) return play(el, [{ opacity: 0 }, { opacity: 1 }], { feel: "out" });
  return play(el, frames, { feel: f });
}

// ---------- 连续形变：用裁切把一块区域变成另一个形状 ----------

/**
 * 让 el 的可见区域从 from（一个元素或 {x,y,w,h} 的屏幕矩形）的位置和形状，长成 el 自己（reverse: true 时反过来收回去）。
 * 用 clip-path 而不是缩放，圆角和文字不会被拉变形：按钮长成面板、进度条收成右端的圆、卡片收回列表槽位都用它。
 */
function morphClip(el, from, { feel: f = "glide", radius = 12, fromRadius = 999, reverse = false } = {}) {
  const a = from instanceof Element ? from.getBoundingClientRect() : { left: from.x, top: from.y, right: from.x + from.w, bottom: from.y + from.h };
  const b = el.getBoundingClientRect();
  const small = `inset(${a.top - b.top}px ${b.right - a.right}px ${b.bottom - a.bottom}px ${a.left - b.left}px round ${fromRadius}px)`;
  const full = `inset(0px 0px 0px 0px round ${radius}px)`;
  if (reduced()) return play(el, reverse ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { feel: "out" });
  const frames = reverse ? [{ clipPath: full }, { clipPath: small }] : [{ clipPath: small }, { clipPath: full }];
  // 收回用加速曲线、更快；展开用手感曲线
  return reverse ? play(el, frames, { feel: "exit", duration: Math.round(pick(f).duration * 0.5) }) : play(el, frames, { feel: f });
}

/** 数字从 from 滚到 to（三次减速）；format 决定显示格式。减少动态效果时直接显示结果。 */
function countTo(el, from, to, { duration = 480, format = (v) => Math.round(v).toLocaleString() } = {}) {
  if (reduced()) { el.textContent = format(to); return Promise.resolve(); }
  return new Promise((done) => {
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      el.textContent = format(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      k < 1 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });
}

// ---------- 5. 滚动推进（一镜到底） ----------

/**
 * 粘性滚动区：section 很高，里面一屏 sticky。滚动进度 p（0–1）带惯性跟随，每帧调用 render(p)。
 * 开了「减少动态效果」时不跟随滚动，只调用一次 render(still)。返回解除函数。
 */
function scrub(section, render, { follow = 0.16, still = 0.45 } = {}) {
  if (reduced()) { render(still); return () => {}; }
  let target = 0, current = 0, raf = 0;
  const progress = () => { const r = section.getBoundingClientRect(); const span = r.height - innerHeight; return span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0; };
  const loop = () => {
    current += (target - current) * follow;
    if (Math.abs(target - current) < 0.0005) current = target;
    render(current);
    raf = current === target ? 0 : requestAnimationFrame(loop);
  };
  const onScroll = () => { target = progress(); if (!raf) raf = requestAnimationFrame(loop); };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll);
  onScroll();
  render(current);
  return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
}

/** 一镜到底的插值工具：把 p 映射到某一段的 0–1，再在两个矩形之间插值。 */
const segment = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpRect = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });

return {enter,press,play,stagger,countTo,reduced};})();
const $=id=>document.getElementById(id);
const defs={
 tours:{title:'Tours',single:'tour',cols:['Código','Nombre','Destino','Precio (S/)','Fecha','Cupos'],fields:[['codigo','Código'],['nombre','Nombre'],['destino','Destino'],['precio','Precio por persona','number'],['fecha','Fecha','date'],['cupos','Cupos','number']]},
 paquetes:{title:'Paquetes',single:'paquete',cols:['Código','Nombre','Descripción','Precio (S/)','Fecha','Servicios','Cupos'],fields:[['codigo','Código'],['nombre','Nombre'],['descripcion','Descripción'],['precio','Precio por persona','number'],['fecha','Fecha','date'],['servicios','Servicios incluidos'],['cupos','Cupos','number']]},
 clientes:{title:'Clientes',single:'cliente',cols:['Código','Nombre','Documento','Nacionalidad','Teléfono','Correo'],fields:[['codigo','Código'],['nombre','Nombre completo'],['documento','DNI / pasaporte'],['nacionalidad','Nacionalidad'],['telefono','Teléfono'],['correo','Correo','email']]},
 reservas:{title:'Reservas',single:'reserva',cols:['Código','Cliente','Tipo','Servicio','Personas','Fecha','Monto (S/)'],fields:[['codigo','Código'],['cliente','Cliente','cliente'],['tipo','Tipo de servicio','tipo'],['servicio','Servicio','servicio'],['cantidad','Cantidad de personas','number']]},
 ventas:{title:'Ventas',single:'venta',cols:['Código','Reserva','Fecha','Monto (S/)'],fields:[['codigo','Código'],['reserva','Reserva','reserva'],['fecha','Fecha','date']]}}
let state={tours:[],paquetes:[],clientes:[],reservas:[],ventas:[],total:0,cupos:0},page='inicio',edit=null,activeModule='reservas',timer,firstRender=true,previousStats=null;
const sol=n=>'S/ '+Number(n).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(cls)a.className=cls;return a};
function toast(s,error=false){const t=$('toast');t.textContent=s;t.classList.toggle('error',error);t.hidden=false;clearTimeout(timer);Motion.enter(t,{from:'up',distance:8,feel:'out'}).catch(()=>{});timer=setTimeout(()=>t.hidden=true,5500)}
function loading(v){$('loading').hidden=!v||$('editor').open;$('editor').setAttribute('aria-busy',String(v&&$('editor').open));document.querySelector('#form button[type=submit]').disabled=v;document.querySelectorAll('#editor button[type=button]').forEach(b=>b.disabled=v)}
const iconMarkup={"inicio":"<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"/>","tours":"<path d=\"M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/>","paquetes":"<rect x=\"3\" y=\"6\" width=\"18\" height=\"15\" rx=\"2\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M8 6v15m8-15v15\"/>","clientes":"<circle cx=\"9\" cy=\"8\" r=\"3\"/><path d=\"M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m5 9v-2a6 6 0 0 0-4-5\"/>","reservas":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7 2v6m10-6v6M3 11h18m-13 5 3 3 5-5\"/>","ventas":"<path d=\"M4 3h16v18l-4-2-4 2-4-2-4 2Z\"/><path d=\"M8 8h8m-8 4h8m-8 4h4\"/>"};
function findRow(m,id){return state[m].find(x=>x[0]===id)}
function service(r){return findRow(r[2]==='Tour'?'tours':'paquetes',r[3])?.[1]||r[3]}
function isPaid(r){return state.ventas.some(v=>v[1]===r[0])}
function overview(){
  const used=state.reservas.reduce((n,r)=>n+Number(r[4]),0), capacity=used+Number(state.cupos), paid=state.reservas.filter(isPaid).length, pending=state.reservas.filter(r=>!isPaid(r));
  const percent=capacity?Math.round(used*100/capacity):0;
  $('ring').style.setProperty('--percent',percent+'%');$('occupancyValue').textContent=percent+'%';$('booked').textContent=used;$('available').textContent=state.cupos;$('capacity').textContent=capacity;
  $('paid').textContent=paid;$('pending').textContent=pending.length;$('payFill').style.width=(state.reservas.length?paid*100/state.reservas.length:0)+'%';$('pendingAmount').textContent=sol(pending.reduce((n,r)=>n+Number(r[6]),0));
}
function render(){
  const m=page==='inicio'?'reservas':page,d=defs[m];$('hero').hidden=page!=='inicio';$('stats').hidden=page!=='inicio';$('title').textContent=page==='inicio'?'Panel general':d.title;$('sectionTitle').textContent=page==='inicio'?'Actividad de reservas':d.title;$('add').querySelector('span').textContent='Nuevo '+d.single;
  document.querySelectorAll('nav button').forEach(b=>{const active=b.dataset.page===page;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  const values=[Number(state.cupos),state.clientes.length,state.reservas.length,Number(state.total)];
  if(!previousStats||values.some((v,i)=>v!==previousStats[i])){
    $('stats').replaceChildren();['Cupos disponibles','Clientes','Reservas','Total vendido'].forEach((label,i)=>{const box=el('div',undefined,'stat'),ic=el('i');ic.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+iconMarkup[['tours','clientes','reservas','ventas'][i]]+'</svg>';const fmt=i===3?sol:n=>Math.round(n).toString();const num=el('strong',fmt(values[i]));box.append(ic,el('small',label),num);$('stats').append(box);if(page==='inicio'&&previousStats&&previousStats[i]!==values[i])Motion.countTo(num,previousStats[i],values[i],{format:fmt,duration:400})});
    previousStats=values;
  }
  overview();
  const query=$('search').value.trim().toLowerCase();
  $('clearSearch').hidden=!query;
  const rows=state[m].filter(r=>{const extra=m==='reservas'?[findRow('clientes',r[1])?.[1],service(r),isPaid(r)?'Con venta':'Pendiente']:[];return [...r,...extra].join(' ').toLowerCase().includes(query)});
  $('count').textContent=rows.length+(rows.length===1?' registro':' registros');
  const table=$('table');table.replaceChildren();const head=el('thead'),hr=el('tr');[...d.cols,...(m==='reservas'?['Estado']:[]),'Acciones'].forEach(c=>hr.append(el('th',c)));head.append(hr);table.append(head);const body=el('tbody');
  if(!rows.length){const row=el('tr'),cell=el('td',query?'Sin resultados.':'No hay registros.','empty');cell.colSpan=d.cols.length+(m==='reservas'?2:1);row.append(cell);body.append(row)}
  rows.forEach(r=>{const tr=el('tr');
    r.forEach((v,i)=>{const money=d.cols[i].includes('(S/)');const cell=el('td',money?sol(v):v,money?'amount':undefined);
      if(m==='reservas'&&i===1){cell.textContent=findRow('clientes',v)?.[1]||v;cell.append(el('span',v,'sub'))}
      if(m==='reservas'&&i===3){cell.textContent=service(r);cell.append(el('span',v,'sub'))}
      tr.append(cell)
    });
    if(m==='reservas'){const td=el('td');td.append(el('span',isPaid(r)?'Con venta':'Pendiente','status '+(isPaid(r)?'paid':'pending')));tr.append(td)}
    const a=el('td'),b=el('button','Editar','action'),c=el('button','Eliminar','action danger');b.type=c.type='button';b.onclick=()=>openForm(m,r);c.onclick=()=>{if(confirm('¿Eliminar '+r[0]+'?'))send(m,'eliminar',{codigo:r[0]})};a.append(b,c);tr.append(a);body.append(tr)
  });table.append(body);
  if(firstRender){firstRender=false;Motion.stagger($('stats').children,{gap:40,distance:7,feel:'out'}).catch(()=>{})}
}
function selectOptions(input,options,value){input.replaceChildren();let p=el('option','Seleccionar…');p.value='';input.append(p);options.forEach(([v,t])=>{let o=el('option',t);o.value=v;input.append(o)});input.value=value||''}
function openForm(m,r=null){activeModule=m;edit=r;let d=defs[m];$('formTitle').textContent=(r?'Editar ':'Registrar ')+d.single;$('fields').replaceChildren();for(const [i,[key,label,type]] of d.fields.entries()){if(key==='codigo')continue;let wrap=el('label',undefined,'field'+(['nombre','descripcion','servicios','correo','servicio'].includes(key)?' wide':''));wrap.append(el('span',label));let input=el(['cliente','tipo','servicio','reserva'].includes(type)?'select':'input');input.name=key;input.id='f_'+key;input.required=true;if(input.tagName==='INPUT'){input.type=type||'text';input.maxLength=180;if(type==='number'){input.min=key==='cupos'&&r?'0':'1';input.max=key==='precio'?'1000000':'10000';input.step=key==='precio'?'0.01':'1'}if(type==='date'&&!r)input.value=new Date().toISOString().slice(0,10);if(r)input.value=r[i];}else if(type==='cliente')selectOptions(input,state.clientes.map(x=>[x[0],x[0]+' · '+x[1]]),r?.[i]);else if(type==='tipo')selectOptions(input,[['Tour','Tour'],['Paquete','Paquete']],r?.[i]||'Tour');else if(type==='reserva')selectOptions(input,state.reservas.map(x=>[x[0],x[0]+' · '+sol(x[6])]),r?.[i]);wrap.append(input);$('fields').append(wrap)}
 if(m==='reservas'){const update=()=>{let items=$('f_tipo').value==='Tour'?state.tours:state.paquetes;selectOptions($('f_servicio'),items.map(x=>[x[0],x[1]+' · '+sol(x[3])+' · '+x[x.length-1]+' cupos']),r?.[3])};$('f_tipo').onchange=update;update()}
 $('formError').hidden=true;$('editor').showModal();Motion.enter($('editor'),{distance:10,scale:.97,feel:'glide'}).catch(()=>{})}
async function send(m,a,values){loading(true);try{let response=await fetch('/api/action',{method:'POST',headers:{'X-Tours-App':'ToursIca'},body:new URLSearchParams({...values,modulo:m,accion:a})});let result=await response.json();if(result.datos){state=result.datos;render()}let message=(result.mensaje||'Sin respuesta').replace(/^(?:(?:Codigo(?: Cliente| del servicio| reserva)?|Nombre|DNI\/Pasaporte|Nacionalidad|Telefono|Correo|Destino|Precio|Fecha|Cupos|Descripcion|Servicios incluidos|Tipo \(Tour\/Paquete\)|Cantidad personas|Nuevo nombre|Nuevo DNI\/Pasaporte|Nueva nacionalidad|Nuevo telefono|Nuevo correo|Nuevo destino|Nuevo precio|Nueva fecha|Nuevos cupos|Nueva descripcion|Nuevos servicios|Nuevo codigo reserva): )+/,'');const ok=response.ok&&/\b(?:registrad[oa]|editad[oa]|eliminad[oa])\./i.test(message);if(ok){if($('editor').open)$('editor').close();toast(message)}else if($('editor').open){$('formError').textContent=message;$('formError').hidden=false}else toast(message,true)}catch(e){if($('editor').open){$('formError').textContent='No se pudo conectar con el servidor.';$('formError').hidden=false}else toast('No se pudo conectar con el servidor.',true)}finally{loading(false)}}
$('form').onsubmit=e=>{e.preventDefault();send(activeModule,edit?'editar':'crear',{...Object.fromEntries(new FormData(e.target)),...(edit?{codigo:edit[0]}:{})})};$('close').onclick=$('cancel').onclick=()=>$('editor').close();$('add').onclick=()=>openForm(page==='inicio'?'reservas':page);$('newBooking').onclick=()=>openForm('reservas');$('search').oninput=render;$('clearSearch').onclick=()=>{$('search').value='';render();$('search').focus()};$('nav').onclick=e=>{let b=e.target.closest('button');if(b){page=b.dataset.page;$('search').value='';render();Motion.enter(document.querySelector('.panel'),{distance:5,feel:'out'}).catch(()=>{})}};
(async()=>{loading(true);try{let response=await fetch('/api/state');if(!response.ok)throw Error();state=await response.json();render()}catch(e){toast('No se pudo conectar con el servidor.')}finally{loading(false)}})();

$('today').textContent=new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Lima'}).format(new Date());
for(const b of document.querySelectorAll('.cta'))Motion.press(b,{scale:.97});
