import {api,esc} from './shared.js';
import {routePoints} from './route-points.js';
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
    <small>${esc(data.city)} · ${esc(when)}</small>
    <strong>${shape(path)}${label} ${esc(temperature)}</strong>
    <small>Open-Meteo ↗</small></a>`;
 }catch{el.textContent='天气暂不可用';}
}

const compact=name=>Array.from(name).length>7?Array.from(name).slice(0,6).join('')+'…':name;
const fix=n=>Math.round(n*10)/10;
const extent=values=>[Math.min(...values),Math.max(...values)];
let geography;
async function coastline(){
 if(!geography)geography=import('./land.js').then(({default:rings})=>rings.map(points=>{
  const [west,east]=extent(points.map(p=>p[0])),[south,north]=extent(points.map(p=>p[1]));
  return {west,east,south,north,points};
 })).catch(()=>[]);
 return geography;
}

export function diagram(points,land=[],large=false){
 if(!points.length)return '';
 const width=440,height=large?260:156,mid=height/2;
 const geo=Number.isFinite(points[0].lat);
 const [s,n]=geo?extent(points.map(p=>p.lat)):[0,0];
 const [w,e]=geo?extent(points.map(p=>p.lon)):[0,0];
 const lat=(s+n)/2,lon=(w+e)/2,cos=Math.max(.15,Math.cos(lat*Math.PI/180));
 const scale=Math.min((width-114)/Math.max(.11,(e-w)*cos),(height-62)/Math.max(.09,n-s));
 const x=v=>fix(width/2+(v-lon)*cos*scale),y=v=>fix(mid+(lat-v)*scale);
 const coast=geo?land.filter(box=>x(box.east)>=0&&x(box.west)<=width&&y(box.north)<=height&&y(box.south)>=0)
  .map(({points})=>'M'+points.map(([a,b])=>x(a)+','+y(b)).join(' ')+'Z').join(''):'';
 const shown=geo?points:points.filter((_,i)=>!i||i===points.length-1||i%Math.ceil((points.length-1)/4)===0);
 const pins=shown.map((p,i)=>({...p,x:geo?x(p.lon):shown.length===1?220:55+330*i/(shown.length-1),y:geo?y(p.lat):mid+(i%2?14:-14)}));
 const segments=[];
 for(let i=1;i<pins.length;i++){
  const a=pins[i-1],b=pins[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<5)continue;
  const offset=Math.min(len*.18,mid*.42)/len;
  const cx=(a.x+b.x)/2+dy*offset,cy=(a.y+b.y)/2-dx*offset;
  const mx=(a.x+b.x+2*cx)/4,my=(a.y+b.y+2*cy)/4;
  segments.push(`<path d="M${a.x} ${a.y}Q${fix(cx)} ${fix(cy)} ${b.x} ${b.y}" fill="none" stroke="#ffda8b" stroke-width="2.6" ${b.flight?'stroke-dasharray="6 4"':''}/>
    ${len>46?`<path transform="translate(${fix(mx)} ${fix(my)}) rotate(${fix(Math.atan2(dy,dx)*180/Math.PI)})" fill="#ffe1a1" d="M7 0 -6 -5 -3 0 -6 5Z"/>`:''}`);
 }
 // Maintain endpoint priority and avoid label collisions around airport clusters.
 const labels=[],used=[],names=new Set();
 for(const p of [pins[0],pins.at(-1),...pins.slice(1,-1)]){
  if(names.has(p.name)||labels.length>=(large?10:5))continue;
  const text=compact(p.name),half=Array.from(text).length*7.6+4;
  const clamp=a=>Math.min(width-half-6,Math.max(half+6,a));
  for(const [dx,dy] of [[0,-20],[0,22],[half+10,0],[-half-10,0],[half+8,-17],[-half-8,17]]){
   const tx=clamp(p.x+dx),ty=p.y+dy;
   if(ty<12||ty>height-10||tx-half<30&&ty<42||!large&&tx+half>300&&ty>height-42)continue;
   if(used.some(u=>Math.abs(tx-u.tx)<half+u.half&&Math.abs(ty-u.ty)<21))continue;
   if(pins.some(q=>Math.abs(tx-q.x)<half+6&&Math.abs(ty-q.y)<15))continue;
   labels.push(`<text x="${tx}" y="${ty+5}">${esc(text)}</text>`);
   used.push({tx,ty,half});names.add(p.name);break;
  }
 }
 const dots=pins.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="${i&&i<pins.length-1?4:6}" fill="${!i?'white':'#ffd385'}" stroke="#173c54" stroke-width="2"/>`).join('');
 return `<svg class="day-map-svg" viewBox="0 0 ${width} ${height}" aria-hidden="true">
  <path d="${coast}" fill="#f0faff" fill-opacity=".18" stroke="#d3eaff" stroke-width=".7" stroke-opacity=".55"/>
  ${geo?'<path d="M19 17l-5 14 5-3 5 3Z" fill="#fff"/><text x="19" y="14" font-size="10" text-anchor="middle" fill="white">N</text>':''}
  ${segments.join('')}${dots}
  <g text-anchor="middle" fill="white" stroke="#19394e" stroke-width="3" paint-order="stroke" font-size="15" font-weight="600">${labels.join('')}</g>
 </svg>`;
}

export function createDayView(onJump){
 const hero=document.querySelector('.hero-inner'),trigger=document.createElement('button');
 trigger.type='button';trigger.className='route-mini';trigger.hidden=true;
 trigger.setAttribute('aria-haspopup','dialog');
 hero.append(trigger);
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
  modal.replaceChildren();trigger.replaceChildren();trigger.hidden=true;
  if(!day)return;
  const points=routePoints(day),active=activeStops(day);
  if(!points.length)return;
  const kind=Number.isFinite(points[0].lat)?'路线示意':'顺序示意';
  const name='第 '+(index+1)+' 天 · '+kind;
  const caption=points.map(p=>p.name).filter((n,i,a)=>n!==a[i-1]).join(' → ');
  const paint=land=>{
   trigger.innerHTML=diagram(points,land)+'<span>'+name+expand+'</span>';
   open=()=>{
    modal.innerHTML=`<div class="route-sheet">
     <header><h2 id="route-title">${name}</h2><button type="button" aria-label="关闭路线图" data-dismiss>×</button></header>
     <div class="route-canvas">${diagram(points,land,true)}</div>
     <strong class="route-caption">${esc(caption)}</strong>
     <p>${kind==='路线示意'?'连线仅表示大致方向，未定位的站点见下方列表。':'坐标不足，按当天的行程顺序展示。'}${day.routeGroups?.some(g=>!g.selectedOptionId)?'待选方案暂未计入。':''}</p>
     <ol>${active.map((s,i)=>`<li><button type="button" data-destination="${esc(s.id)}"><b>${i+1}</b><time>${esc(s.time||'待定')}</time><span>${esc(s.title)}</span>›</button></li>`).join('')}</ol></div>`;
    modal.showModal();
   };
   if(modal.open)modal.querySelector('.route-canvas').innerHTML=diagram(points,land,true);
  };
  trigger.setAttribute('aria-label','查看'+name+'，'+caption);
  trigger.hidden=false;paint([]);
  if(Number.isFinite(points[0].lat))coastline().then(land=>{if(ticket===version)paint(land);});
 }};
}
