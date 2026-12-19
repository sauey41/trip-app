import {esc} from './shared.js';
import {stationPoint,routeViews} from './route-points.js';
import {activeStops} from './branches.js';
import {mountMap} from './day-view.js';

const icon=path=>`<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d="${path}"/></svg>`;
const cross=icon('M12 1v4m0 14v4M1 12h4m14 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0');
const layers=icon('m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5');
const pair=p=>[p.lat,p.lon];
const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
export function meters(a,b){
 const rad=Math.PI/180;
 const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lon-b.lon)*rad/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
export const distanceText=m=>m<10?'不足 10 米':m<1000?Math.round(m/10)*10+' 米':(m/1000).toFixed(m<10000?1:0)+' 公里';
export function nearby(fix,points){
 if(!valid(fix)||!Number.isFinite(fix.accuracy)||fix.accuracy>1000)return [];
 return points.filter(p=>valid(p)&&['pin','landmark'].includes(p.precision))
  .map(p=>({...p,distance:meters(fix,p)})).sort((a,b)=>a.distance-b.distance);
}

export function createLocator(geo,{update,fail,waiting}){
 let id,retry,version=0;
 function stop(){
  version++;clearTimeout(retry);retry=null;
  if(id!==undefined)geo.clearWatch(id);
  id=undefined;
 }
 function start(){
  stop();
  const current=version;
  const error=e=>{
   if(current!==version)return;
   if(e.code===1){stop();fail(e.code);return;}
   // A mobile radio handoff can briefly interrupt an active watch.
   if(!retry){
    waiting?.();
    retry=setTimeout(()=>{if(current===version){stop();fail(e.code);}},12000);
   }
  };
  try{
   const handle=geo.watchPosition(position=>{
    if(current!==version)return;
    const {latitude:lat,longitude:lon,accuracy}=position.coords;
    if(!valid({lat,lon})||!Number.isFinite(accuracy)||accuracy<0)return error({code:2});
    clearTimeout(retry);retry=null;
    update({lat,lon,accuracy,time:position.timestamp});
   },error,{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
   if(current===version)id=handle;
   else geo.clearWatch(handle);
  }catch{error({code:1});}
 }
 return {start,stop};
}

export function mountAtlas(container,day){
 const stops=activeStops(day);
 const points=stops.flatMap((s,i)=>{
  const p=stationPoint(s);
  return p?[{...p,index:i,name:p.name||s.title,flight:s.kind==='flight'}]:[];
 });
 const side=container.closest('.atlas-layout');
 const next=stops.findIndex(s=>(s.progress??(s.status==='done'?'completed':'upcoming'))==='upcoming');
 const views=routeViews(points);
 container.innerHTML=`<div class="atlas-tools">
  <button type="button" data-locate aria-pressed="false">${cross}<span>定位我</span></button>
  <button type="button" data-streets aria-pressed="false">${layers}<span>街道图</span></button>
  <button type="button" data-fit>下一站</button>
 </div>
 <div class="atlas-static"></div>
 <div class="atlas-interactive" hidden>
  ${points.length?`<div class="route-tabs">${views.map((v,i)=>`<button type="button" data-focus-section="${i}" aria-pressed="${!i}">${esc(v.name)}</button>`).join('')}</div>`:''}
  <div class="geo-frame">
   <div class="geo-map" role="region" aria-label="当日地图，双指缩放或拖动查看"></div>
   <button hidden type="button" class="follow-me" data-follow title="回到我的位置" aria-label="回到我的位置">${cross}</button>
  </div>
  <div class="geo-legend">${points.length?'编号对应下方站点，虚线仅示意方向。':'当天没有可标注的坐标。'}${points.some(p=>p.precision==='area')?'空心标记为大致区域。':''}${points.length<stops.length&&points.length?'部分站点缺少坐标。':''}</div>
 </div>
 <div class="geo-info">
  <span role="status" data-gps-status></span>
  <button type="button" hidden data-nearby></button>
  <span data-tile-status role="status"></span>
 </div>
 <dialog class="street-confirm" aria-label="开启街道图">
  <h3>查看街道和地名</h3><p>开启后，浏览器会向 OpenStreetMap 请求当前画面的地图图块，对方能推知浏览区域。定位开启时，这可能包含你所在的街区。</p>
  <form method="dialog"><button value="cancel">取消</button><button value="open">开启街道图</button></form>
 </dialog>`;
 const find=selector=>container.querySelector(selector);
 const original=find('.atlas-static'),interactive=find('.atlas-interactive'),canvas=find('.geo-map');
 original.classList.add('atlas');
 if(stops.length)mountMap(original,day);
 else original.innerHTML='<p>打开定位查看当前位置，或切换到街道图。</p>';
 const locate=find('[data-locate]'),street=find('[data-streets]'),followBtn=find('[data-follow]');
 const status=find('[data-gps-status]'),nearest=find('[data-nearby]'),tileStatus=find('[data-tile-status]');
 const confirm=find('.street-confirm');
 let L,map,tiles,terrain,pinGroup,marker,circle,watching=false,fix,following=false;
 let session=0,removed=false,loading,expiry,observer,openLocal=false;
 const nextDistance=side.querySelector('[data-next-distance]');
 const describe=m=>m<10?'直线不足 10 米':'直线约 '+distanceText(m);
 const idle='位置仅自己可见，离开地图后停止定位。';
 status.textContent=idle;
 const rows=[...side.querySelectorAll('.atlas-place')];
 if(next<0)find('[data-fit]').hidden=true;
 const rowDistances=rows.map(r=>r.querySelector('[data-distance]'));
 const setSelected=i=>rows.forEach((r,index)=>r.classList.toggle('geo-selected',index===i));
 function selectSection(i){
  for(const button of container.querySelectorAll('[data-focus-section]'))
   button.setAttribute('aria-pressed',String(Number(button.dataset.focusSection)===i));
 }
 function focusUser(on){
  following=on;followBtn.setAttribute('aria-pressed',String(on));if(on)selectSection(-1);
 }
 function frame(list){
  focusUser(false);
  if(list.length)map.fitBounds(list.map(pair),{padding:[54,56],maxZoom:list.every(p=>p.precision==='area')?11:16,animate:false});
  else if(fix)map.setView(pair(fix),15);
  else map.setView([28,115],3);
 }
 function fit(i=0){
  frame(views[i].points);selectSection(i);
 }
 function showRow(i){
  setSelected(i);
  rows[i]?.querySelector('[data-atlas-jump]')?.focus({preventScroll:true});
  rows[i]?.scrollIntoView({block:'center',behavior:'smooth'});
 }
 function pins(){
  pinGroup.clearLayers();
  const clusters=[];
  for(const p of points){
   const pixel=map.latLngToContainerPoint(pair(p));
   const group=clusters.find(c=>c.pixel.distanceTo(pixel)<33);
   if(group)group.items.push(p);else clusters.push({pixel,items:[p]});
  }
  for(const {items} of clusters){
   const p=items.find(p=>p.index===next)||items[0];
   const title=items.map(x=>(x.index+1)+' '+stops[x.index].title).join(' · ');
   const group=items.length>1;
   const symbol=L.divIcon({className:'geo-pin'+(p.index===next?' geo-next':'')+(p.precision==='area'?' geo-area':''),
    iconSize:[30,30],html:'<b>'+(p.index+1)+'</b>'+(group?'<small>+'+(items.length-1)+'</small>':'')});
   const pin=L.marker(pair(p),{icon:symbol,title,alt:title}).addTo(pinGroup);
   pin.getElement()?.setAttribute('aria-label',title);
   pin.on('click',()=>{
    if(group&&map.getZoom()<17&&items.some(x=>meters(x,p)>10)){frame(items);selectSection(-1);}
    else showRow(p.index);
   });
   if(clusters.length<=4||p.index===next){
    const text=document.createElement('span');
    text.textContent=Array.from(p.name).slice(0,10).join('')+(Array.from(p.name).length>10?'…':'');
    const x=map.latLngToContainerPoint(pair(p)).x;
    const space=Math.min(77,Array.from(text.textContent).length*6+10);
    const shift=x<space?space-x:x>map.getSize().x-space?map.getSize().x-space-x:0;
    pin.bindTooltip(text,{permanent:true,direction:'bottom',offset:[Math.abs(shift)<space?shift:0,15],className:'geo-name'});
   }
  }
 }


 function ready(){
  if(!loading)loading=import('./leaflet.js').then(()=>{
   if(removed)return;
   L=window.L;
   map=L.map(canvas,{zoomControl:false,attributionControl:false,minZoom:2,maxZoom:18,zoomAnimation:false,scrollWheelZoom:false});
   L.control.zoom({position:'topright',zoomInTitle:'放大',zoomOutTitle:'缩小'}).addTo(map);
   L.control.scale({imperial:false,maxWidth:78}).addTo(map);
   L.control.attribution({prefix:false}).addTo(map);
   map.createPane('coast').style.zIndex='250';
   pinGroup=L.layerGroup().addTo(map);
   for(let i=1;i<points.length;i++){
    L.polyline([pair(points[i-1]),pair(points[i])],{className:'geo-leg',weight:3,dashArray:points[i].flight?'4 9':'7 6',interactive:false}).addTo(map);
   }
   map.on('zoomend',()=>{if(map.hasLayer(pinGroup)&&map.getZoom()!==undefined)pins();});
   const manual=()=>{focusUser(false);selectSection(-1);};
   map.on('dragstart',manual);
   canvas.addEventListener('keydown',manual);
   canvas.addEventListener('touchstart',e=>{if(e.touches.length>1)manual();},{passive:true});
   observer=new ResizeObserver(()=>{if(!removed&&!interactive.hidden&&map.getZoom()!==undefined)map.invalidateSize({pan:false});});
   observer.observe(canvas);
   import('./land.js').then(({default:rings})=>{
    if(removed)return;
    terrain=L.polygon(rings.map(r=>r.map(([x,y])=>[y,x])),{pane:'coast',interactive:false,stroke:true,color:'#b0cfce',weight:1,fillColor:'#f4f6ee',fillOpacity:1});
    if(!tiles)terrain.addTo(map);
   }).catch(()=>{});
  });
  return loading;
 }
 function showLive(){
  if(!interactive.hidden)return;
  interactive.hidden=false;original.hidden=true;
  map.invalidateSize({pan:false});fit();pins();
 }
 function restore(){
  if(tiles||watching||openLocal)return;
  interactive.hidden=true;original.hidden=false;
 }
 function streets(on){
  tileStatus.textContent='';
  if(on){
   showLive();
   terrain?.remove();
   const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    referrerPolicy:'origin',maxZoom:18,keepBuffer:1,updateWhenIdle:true
   });
   tiles=layer;
   let errors=0,loaded=0;
   layer.on('tileload',()=>loaded++);
   layer.on('tileerror',()=>{if(tiles===layer)errors++;});
   layer.on('load',()=>{
    if(removed||tiles!==layer)return;
    if(!errors){loaded=0;return;}
    if(!loaded)queueMicrotask(()=>{
     // Let Leaflet finish its tile callbacks before removing the failed layer.
     if(removed||tiles!==layer)return;
     streets(false);tileStatus.textContent='街道图加载失败，已恢复路线示意。';
    });
    else tileStatus.textContent='部分街道图块未加载，请检查网络。';
    errors=loaded=0;
   });
   layer.addTo(map);
  }else{
   const previous=tiles;tiles=null;previous?.remove();terrain?.addTo(map);restore();
  }
  street.setAttribute('aria-pressed',String(!!tiles));
  street.querySelector('span').textContent=tiles?'关闭街道':'街道图';
 }
 function recenter(){
  if(!fix)return;
  const target=points.find(p=>p.index===next&&p.precision!=='area');
  if(!tiles&&target&&meters(fix,target)<20000)frame([fix,target]);
  else map.setView(pair(fix),fix.accuracy>1000?10:15,{animate:false});
  focusUser(true);
 }
 function showFix(value){
  if(!watching||removed)return;
  const first=!fix;
  fix=value;showLive();
  const pos=pair(value);
  if(!circle){
   circle=L.circle(pos,{radius:value.accuracy,color:'#1476ea',fillOpacity:.12,weight:1,interactive:false}).addTo(map);
   marker=L.marker(pos,{interactive:false,zIndexOffset:1000,icon:L.divIcon({className:'geo-me',html:'<b></b>',iconSize:[18,18]})}).addTo(map);
  }else{
   circle.setLatLng(pos).setRadius(value.accuracy);marker.setLatLng(pos);
  }
  followBtn.hidden=false;
  marker.getElement()?.classList.remove('geo-stale');
  if(first)recenter();
  else if(following&&!map.getBounds().pad(-.24).contains(pos))map.panTo(pos,{animate:false});
  const closest=nearby(fix,points);
  const time=new Date(value.time).toLocaleTimeString('zh-CN',{hour12:false});
  status.textContent='定位中 · 精度约 '+Math.ceil(value.accuracy)+' 米 · '+time+' 更新';
  if(!closest.length)status.textContent+=value.accuracy>1000?' · 定位范围过大':' · 无精确站点';
  else{
   const p=closest[0];
   nearest.dataset.nearby=p.index;
   nearest.textContent='最近 · '+stops[p.index].title+' · '+describe(p.distance)+'  ›';
  }
  nearest.hidden=!closest.length;
  for(const [i,el] of rowDistances.entries()){
   const p=closest.find(p=>p.index===i);
   el.textContent=p?(p.precision==='landmark'?'参考点 · ':'')+describe(p.distance):'';
   if(i===next&&nextDistance)nextDistance.textContent=el.textContent;
  }
  clearTimeout(expiry);
  expiry=setTimeout(()=>{
   marker?.getElement()?.classList.add('geo-stale');
   status.textContent='等待位置更新 · 上次定位 '+time;
   clearDistances();
  },120000);
 }
 function clearDistances(){
  if(nextDistance)nextDistance.textContent='';
  nearest.hidden=true;nearest.textContent='';
  rowDistances.forEach(el=>el.textContent='');
 }
 function stop(message=idle){
  session++;locator.stop();clearTimeout(expiry);
  watching=false;fix=null;focusUser(false);followBtn.hidden=true;
  marker?.remove();circle?.remove();marker=circle=null;
  locate.setAttribute('aria-pressed','false');locate.querySelector('span').textContent='定位我';
  clearDistances();
  status.textContent=message;
  if(!removed){restore();if(!interactive.hidden)fit();}
 }
 const locator=createLocator(navigator.geolocation,{
  update:value=>{
   const ticket=session;
   ready().then(()=>{if(ticket===session)showFix(value);}).catch(failed);
  },
  waiting:()=>{clearDistances();marker?.getElement()?.classList.add('geo-stale');status.textContent='信号暂时中断，正在重新定位…';},fail:code=>stop(code===1?'未获得定位权限。请在手机系统和浏览器的网站设置中允许定位。':
   code===3?'定位超时，请到开阔处重试。':'暂时无法获取位置，请检查系统定位服务。')
 });
 function failed(){
  loading=null;
  if(!removed)stop('暂时无法加载互动地图，请刷新后重试。');
 }
 locate.onclick=async()=>{
  if(watching){stop();return;}
  if(!window.isSecureContext){status.textContent='定位需要 HTTPS，请使用安全网址打开。';return;}
  if(!navigator.geolocation){status.textContent='当前浏览器不支持定位，请用手机系统浏览器打开。';return;}
  watching=true;
  locate.setAttribute('aria-pressed','true');locate.querySelector('span').textContent='停止定位';
  status.textContent='正在获取位置，请允许浏览器使用定位…';
  locator.start();
 };
 followBtn.onclick=recenter;
 nearest.onclick=()=>showRow(Number(nearest.dataset.nearby));
 street.onclick=()=>{
  if(tiles){streets(false);return;}
  confirm.returnValue='';confirm.showModal();
 };
 confirm.onclose=async()=>{
  if(confirm.returnValue!=='open'||removed)return;
  try{await ready();if(!removed)streets(true);}catch{failed();}
 };
 find('[data-fit]').onclick=()=>{
  const target=rows[next]?.querySelector('[data-map-pin]');
  if(target&&!target.hidden)target.click();
  else showRow(next);
 };
 interactive.addEventListener('click',e=>{
  const tab=e.target.closest('[data-focus-section]');
  if(tab){
   const index=Number(tab.dataset.focusSection);
   if(index===0){openLocal=false;restore();}
   if(!interactive.hidden)fit(index);
   else{
    original.querySelector('[data-section-index="0"]')?.click();
    original.querySelector('[data-zoom="reset"]')?.click();
   }
  }
 });
 for(const p of points){
  const button=rows[p.index].querySelector('[data-map-pin]');
  button.hidden=false;
  button.onclick=async()=>{
   try{
    await ready();if(removed)return;
    openLocal=true;showLive();frame([p]);selectSection(-1);setSelected(p.index);
    container.scrollIntoView({block:'center',behavior:'smooth'});
   }catch{failed();}
  };
 }
 const pause=()=>{if(watching)stop('已暂停定位，点「定位我」继续。');};
 const visibility=()=>{if(document.hidden)pause();};
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',pause);
 return ()=>{
  removed=true;stop();observer?.disconnect();map?.remove();
  document.removeEventListener('visibilitychange',visibility);
  window.removeEventListener('pagehide',pause);
 };
}
