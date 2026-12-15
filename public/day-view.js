import {api,esc} from './shared.js';
import {routePoints,routeViews} from './route-points.js';
import {activeStops} from './branches.js';

const shape=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const expand=shape('M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7');
const sparkle=shape('M10 3c.9 6 2 8 8 9-6 1-7.1 3-8 9-.9-6-2-8-8-9 6-1 7.1-3 8-9Zm9-1v6m-3-3h6');
export const estimateButton=count=>count?`<button type="button" class="estimate-day" data-estimate-day>${sparkle}MiMo 估算路程时间<span>${Math.min(count,40)} 段</span></button>`:'';

const cloud='M6 18a4 4 0 1 1 1-8 6 6 0 0 1 11.6 1A3.5 3.5 0 1 1 18 18Z';
function conditions(code){
 if(code===0)return ['晴','M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19'];
 if(code<=3)return [code===3?'阴':'多云',cloud];
 if(code<=48)return ['雾','M3 7h16M6 12h15M3 17h14'];
 if(code>=95)return ['雷雨',cloud+'M13 15l-2 4h3l-2 4'];
 if((code>=71&&code<=77)||code>=85)return ['雪','M12 2v20m-9-15 18 10M3 17 21 7M9 4l3 3 3-3m-6 16 3-3 3 3M3 11l4-2-1-4m12 14-1-4 4-2M3 13l4 2-1 4M18 5l-1 4 4 2'];
 return ['雨',cloud+'M7 21l-1 2m6-2-1 2m6-2-1 2'];
}
export async function showWeather(el,id,day){
 if(!el)return;
 const url='/api/trips/'+encodeURIComponent(id)+'/days/'+encodeURIComponent(day.id)+'/weather';
 try{
  const data=await api(url);
  if(!el.isConnected)return;
  if(data.kind==='unknown'){el.hidden=true;return;}
  if(data.kind==='unavailable')throw Error();
  const [label,path]=conditions(data.code);
  const forecast=data.kind==='forecast';
  const when=forecast?data.date.slice(5).replace('-','/')+' 预报':'现在';
  const temperature=forecast?data.low+'° / '+data.high+'°':data.temp+'°C';
  const detail=forecast?'出行日天气':('当地 '+data.time.replace('T',' ')+'，非出行日预报');
  el.innerHTML=`<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" title="${esc(detail)} · Open-Meteo">
    ${shape(path)}<span>${esc(data.city)} · ${esc(when)}<small>Open-Meteo ↗</small></span>
    <strong><span>${label}</span> ${esc(temperature)}</strong></a>`;
 }catch{el.textContent='天气暂不可用';}
}

const compact=name=>Array.from(name).length>9?Array.from(name).slice(0,8).join('')+'…':name;
const fix=n=>Math.round(n*10)/10;
const extent=values=>[Math.min(...values),Math.max(...values)];
let geography;
async function coastline(){
 if(!geography)geography=import('./land.js').then(({default:rings})=>rings.map(points=>{
  const [west,east]=extent(points.map(p=>p[0])),[south,north]=extent(points.map(p=>p[1]));
  return {west,east,south,north,path:'M'+points.join(' ')+'Z'};
 })).catch(()=>[]);
 return geography;
}

const width=440,fullHeight=292;
export function diagram(points,land=[],large=false,camera={zoom:1,x:0,y:0}){
 if(!points.length)return '';
 const height=large?fullHeight:(camera.height||156),mid=height/2;
 const geo=Number.isFinite(points[0].lat);
 const [s,n]=geo?extent(points.map(p=>p.lat)):[0,0];
 const [w,e]=geo?extent(points.map(p=>p.lon)):[0,0];
 const lat=(s+n)/2,lon=(w+e)/2,cos=Math.max(.15,Math.cos(lat*Math.PI/180));
 const span=points.length>1 ? .002 : .09;
 const inset=large?48:0;
 const scale=Math.min((width-inset-114)/Math.max(span,(e-w)*cos),(height-74)/Math.max(span,n-s))*camera.zoom;
 const cx0=(width-inset)/2+camera.x,cy0=mid+camera.y;
 const x=v=>fix(cx0+(v-lon)*cos*scale),y=v=>fix(cy0+(lat-v)*scale);
 const coast=geo?land.filter(box=>x(box.east)>=0&&x(box.west)<=width&&y(box.north)<=height&&y(box.south)>=0)
  .map(box=>box.path).join(''):'';
 const transform='matrix('+[scale*cos,0,0,-scale,cx0-lon*scale*cos,cy0+lat*scale].join(' ')+')';
 const shown=geo?points:points.filter((_,i)=>!i||i===points.length-1||i%Math.ceil((points.length-1)/4)===0);
 const pins=shown.map((p,i)=>({...p,name:p.city&&scale<50?p.city:p.name,x:geo?x(p.lon):shown.length===1?220:55+330*i/(shown.length-1),y:geo?y(p.lat):mid+(i%2?14:-14)}));
 const segments=[];
 for(let i=1;i<pins.length;i++){
  const a=pins[i-1],b=pins[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<5)continue;
  const offset=Math.min(len*(b.flight ? .18 : .09),mid*.42*camera.zoom)/len;
  const cx=(a.x+b.x)/2+dy*offset,cy=(a.y+b.y)/2-dx*offset;
  const mx=(a.x+b.x+2*cx)/4,my=(a.y+b.y+2*cy)/4;
  segments.push(`<path d="M${a.x} ${a.y}Q${fix(cx)} ${fix(cy)} ${b.x} ${b.y}" fill="none" stroke="#ffda8b" stroke-width="2.6" ${b.flight?'stroke-dasharray="6 4"':''}/>
    ${len>46?`<path transform="translate(${fix(mx)} ${fix(my)}) rotate(${fix(Math.atan2(dy,dx)*180/Math.PI)})" fill="#ffe1a1" d="M7 0 -6 -5 -3 0 -6 5Z"/>`:''}`);
 }
 // Maintain endpoint priority and avoid label collisions around airport clusters.
 const labels=[],used=[],names=new Set();
 for(const p of [pins[0],pins.at(-1),...pins.slice(1,-1)]){
  if(names.has(p.name)||labels.length>=(large?10:5))continue;
  if(p.x<0||p.x>width||p.y<0||p.y>height)continue;
  const text=compact(p.name),half=Array.from(text).length*7.6+4;
  const clamp=a=>Math.min(width-inset-half-6,Math.max(half+6,a));
  for(const [dx,dy] of [[0,-20],[0,22],[half+10,0],[-half-10,0],[half+8,-17],[-half-8,17]]){
   const tx=clamp(p.x+dx),ty=p.y+dy;
   if(ty<12||ty>height-10||tx-half<30&&ty<42||!large&&tx+half>300&&ty>height-42||large&&tx-half<96&&ty>height-46)continue;
   if(used.some(u=>Math.abs(tx-u.tx)<half+u.half&&Math.abs(ty-u.ty)<21))continue;
   if(pins.some(q=>Math.abs(tx-q.x)<half+6&&Math.abs(ty-q.y)<15))continue;
   labels.push(`<text x="${tx}" y="${ty+5}">${esc(text)}</text>`);
   used.push({tx,ty,half});names.add(p.name);break;
  }
 }
 const target=camera.markNext&&pins.find(p=>p.next);
 const halo=target?`<g transform="translate(${target.x} ${target.y})"><circle r="13" fill="#ffda8b" fill-opacity=".32" stroke="white" stroke-width="1.6"/><circle r="7" fill="#ffda8b" stroke="#173c54" stroke-width="2"/></g>`:'';
 const dots=pins.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="${i&&i<pins.length-1?4:6}" fill="${!i?'white':'#ffd385'}" stroke="#173c54" stroke-width="2"/>`).join('');
 return `<svg class="day-map-svg" viewBox="0 0 ${width} ${height}" aria-hidden="true">
  <path d="${coast}" transform="${transform}" vector-effect="non-scaling-stroke" fill="#f0faff" fill-opacity=".18" stroke="#d3eaff" stroke-width=".7" stroke-opacity=".55"/>
  ${geo?'<path d="M19 17l-5 14 5-3 5 3Z" fill="#fff"/><text x="19" y="14" font-size="10" text-anchor="middle" fill="white">N</text>':''}
  ${segments.join('')}${dots}${halo}
  ${geo&&large?scaleBar(scale,height):''}
  <g text-anchor="middle" fill="white" stroke="#19394e" stroke-width="3" paint-order="stroke" font-size="15" font-weight="600">${labels.join('')}</g>
 </svg>`;
}

function scaleBar(scale,h){
 const max=74*111200/scale,unit=10**Math.floor(Math.log10(max));
 const meters=[5,2,1].find(n=>n*unit<=max)*unit;
 const label=meters>=1000?meters/1000+' km':meters+' m';
 return `<g transform="translate(16 ${h-14})"><path d="M0 -5V0H${fix(meters*scale/111200)}v-5" fill="none" stroke="white" stroke-width="1.6"/><text y="-9" font-size="13" fill="white">${label}</text></g>`;
}

const routeCaption=points=>points.map(p=>p.name).filter((n,i,a)=>n!==a[i-1]).join(' → ');
function mapControls(views){
 const tabs=views.length>1?`<div class="route-tabs" role="group" aria-label="放大查看路段">${views.map((v,i)=>
  `<button type="button" data-section-index="${i}" aria-pressed="${!i}">${esc(v.name)}</button>`).join('')}</div>`:'';
 return tabs+`<div class="map-frame">
   <div class="route-canvas" tabindex="0" role="group" aria-label="路线图，可拖动、双指缩放或用方向键及加减键调整"></div>
   <div class="map-tools">
    <button type="button" data-zoom="in" aria-label="放大" title="放大">+</button>
    <button type="button" data-zoom="out" aria-label="缩小" title="缩小">−</button>
    <button type="button" data-zoom="reset" aria-label="复位" title="复位">${shape('M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5')}</button>
   </div>
  </div>`;
}

function wireMap(sheet,views,getLand){
 const canvas=sheet.querySelector('.route-canvas');
 const state={zoom:1,x:0,y:0,markNext:sheet.classList.contains('atlas')},pointers=new Map();
 // Stop at a neighbourhood scale even when starting with a single short leg.
 const limits=views.map(({points})=>{
  const [s,n]=extent(points.map(p=>p.lat)),[w,e]=extent(points.map(p=>p.lon));
  const span=Math.max(n-s,(e-w)*Math.cos((s+n)*Math.PI/360));
  return Math.max(2,Math.min(4096,span*520));
 });
 const tabs=sheet.querySelectorAll('[data-section-index]');
 let selected=0,frame;
 const paint=()=>{
  canvas.innerHTML=diagram(views[selected].points,getLand(),true,state);
  sheet.querySelector('[data-zoom="out"]').disabled=state.zoom<=1;
  sheet.querySelector('[data-zoom="in"]').disabled=state.zoom>=limits[selected];
 };
 const update=()=>{
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(paint);
 };
 function reset(){
  Object.assign(state,{zoom:1,x:0,y:0});update();
 }
 function transform(factor,anchor={x:0,y:0},dx=0,dy=0){
  const zoom=Math.min(limits[selected],Math.max(1,state.zoom*factor)),ratio=zoom/state.zoom;
  for(const [key,size,delta] of [['x',width-48,dx],['y',fullHeight,dy]]){
   const bound=(zoom-1)*size/2;
   state[key]=Math.min(bound,Math.max(-bound,anchor[key]+(state[key]-anchor[key])*ratio+delta));
  }
  state.zoom=zoom;update();
 }
 function position(e){
  const rect=canvas.getBoundingClientRect();
  return {x:(e.clientX-rect.left)*width/rect.width-(width-48)/2,y:(e.clientY-rect.top)*fullHeight/rect.height-fullHeight/2};
 }
 function gesture(){
  const [a,b]=pointers.values();
  return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:{...a,d:1};
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||pointers.size>=2)return;
  pointers.set(e.pointerId,position(e));canvas.setPointerCapture(e.pointerId);
 });
 canvas.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)||pointers.size===1&&state.zoom===1)return;
  const before=gesture();pointers.set(e.pointerId,position(e));const after=gesture();
  transform(after.d/before.d,before,after.x-before.x,after.y-before.y);
 });
 for(const type of ['lostpointercapture','pointerup','pointercancel'])canvas.addEventListener(type,e=>pointers.delete(e.pointerId));
 canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  transform(Math.exp(Math.max(-.6,Math.min(.6,-e.deltaY*(e.deltaMode ? .04 : .003)))),position(e));
 },{passive:false});
 canvas.addEventListener('dblclick',e=>transform(2,position(e)));
 canvas.addEventListener('keydown',e=>{
  const delta={ArrowDown:[0,-32],ArrowUp:[0,32],ArrowLeft:[32,0],ArrowRight:[-32,0]}[e.key];
  if(delta)transform(1,undefined,...delta);
  else if(e.key==='+'||e.key==='=')transform(2);
  else if(e.key==='-')transform(.5);
  else if(e.key==='0')reset();
  else return;
  e.preventDefault();
 });
 sheet.querySelector('.map-tools').addEventListener('click',e=>{
  const action=e.target.closest('button')?.dataset.zoom;
  if(action==='reset')reset();
  else if(action)transform(action==='in'?2:.5);
 });
 tabs.forEach((tab,i)=>tab.addEventListener('click',()=>{
  selected=i;
  tabs.forEach(btn=>btn.setAttribute('aria-pressed',String(btn===tab)));
  sheet.querySelector('.route-caption').textContent=routeCaption(views[i].points);
  reset();
 }));
 paint();
 return update;
}

export function mountMap(container,day){
 const points=routePoints(day);
 if(!points.length)return;
 const geo=Number.isFinite(points[0].lat),views=routeViews(points);
 const interactive=geo&&points.length>1;
 const pending=day.routeGroups?.some(g=>!g.selectedOptionId);
 const info=geo?'地点为大致位置，连线仅示意方向':'坐标不足，仅显示站点顺序';
 container.innerHTML=`${interactive?mapControls(views):'<div class="route-canvas"></div>'}
  <strong class="route-caption">${esc(routeCaption(points))}</strong>
  <p>${info}，未使用实时定位。${pending?'待选方案暂未计入。':''}</p>`;
 let land=[];
 const repaint=interactive?wireMap(container,views,()=>land):()=>{
  container.querySelector('.route-canvas').innerHTML=diagram(points,land,true,{zoom:1,x:0,y:0,markNext:true});
 };
 if(!interactive)repaint();
 if(geo)coastline().then(data=>{if(container.isConnected){land=data;repaint();}});
}

export function createDayView(onJump){
 const hero=document.querySelector('.hero-inner'),trigger=document.createElement('button');
 trigger.type='button';trigger.className='route-mini';trigger.hidden=true;
 trigger.setAttribute('aria-haspopup','dialog');
 const plot=document.createElement('span'),label=document.createElement('span');
 plot.className='mini-plot';label.className='mini-label';
 trigger.append(plot,label);
 hero.append(trigger);
 let previewPoints=[],previewLand=[];
 function drawPreview(){
  if(!plot.clientWidth||!plot.clientHeight||!previewPoints.length)return;
  const height=Math.max(112,Math.round(width*plot.clientHeight/plot.clientWidth));
  plot.innerHTML=diagram(previewPoints,previewLand,false,{zoom:1,x:0,y:0,height});
 }
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(drawPreview).observe(plot);
 else window.addEventListener('resize',drawPreview);
 const modal=document.createElement('dialog');
 modal.className='day-overview';modal.setAttribute('aria-labelledby','route-title');
 document.body.append(modal);
 modal.addEventListener('click',event=>{
  const jump=event.target.closest('[data-destination]');
  if(jump||event.target===modal||event.target.closest('[data-dismiss]'))modal.close();
  if(jump)onJump(jump.dataset.destination);
 });
 let version=0,open;
 trigger.onclick=()=>open?.();
 return {open:()=>open?.(),render(day,index){
  version++;
  const ticket=version;
  open=null;
  if(modal.open)modal.close();
  modal.replaceChildren();plot.replaceChildren();label.replaceChildren();trigger.hidden=true;
  previewPoints=[];previewLand=[];
  if(!day)return;
  const points=routePoints(day),active=activeStops(day);
  if(!points.length)return;
  const kind=Number.isFinite(points[0].lat)?'路线示意':'顺序示意';
  const name='第 '+(index+1)+' 天 · '+kind;
  const caption=routeCaption(points),views=routeViews(points);
  const interactive=kind==='路线示意'&&points.length>1;
  let terrain=[],repaint;
  label.innerHTML=name+expand;
  previewPoints=points;
  const paint=land=>{
   terrain=land;
   previewLand=land;
   drawPreview();
   open=()=>{
    modal.innerHTML=`<div class="route-sheet">
     <header><h2 id="route-title">${name}</h2><button type="button" aria-label="关闭路线图" data-dismiss>×</button></header>
     ${interactive?mapControls(views):`<div class="route-canvas">${diagram(points,land,true)}</div>`}
     <strong class="route-caption">${esc(caption)}</strong>
     <p>${kind==='路线示意'?'连线表示大致方向，下方列出当天全部行程。':'坐标不足，按当天的行程顺序展示。'}${day.routeGroups?.some(g=>!g.selectedOptionId)?'待选方案暂未计入。':''}</p>
     <ol>${active.map((s,i)=>`<li><button type="button" data-destination="${esc(s.id)}"><b>${i+1}</b><time>${esc(s.time||'待定')}</time><span>${esc(s.title)}</span>›</button></li>`).join('')}</ol></div>`;
    if(interactive)repaint=wireMap(modal.querySelector('.route-sheet'),views,()=>terrain);
    modal.showModal();modal.scrollTop=0;
   };
   if(modal.open){
    if(repaint)repaint();
    else modal.querySelector('.route-canvas').innerHTML=diagram(points,land,true);
   }
  };
  trigger.setAttribute('aria-label','查看'+name+'，'+caption);
  trigger.hidden=false;paint([]);
  if(Number.isFinite(points[0].lat))coastline().then(land=>{if(ticket===version)paint(land);});
 }};
}
