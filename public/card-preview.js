import {activeStops} from './branches.js';
import {stopTimeText} from './schedule.js';
import {renderStopCard,previousToBranch} from './stop-card.js';
import {restoreThumbnail} from './planner.js';

// Use the branch's own ordered stops, including when previewing an unselected option.
function contextFor(day,stop){
 for(const group of day.routeGroups||[]){
  const option=group.options.find(o=>o.stopIds.includes(stop.id));
  if(!option)continue;
  const stops=option.stopIds.map(id=>day.stops.find(s=>s.id===id)).filter(Boolean);
  const index=stops.indexOf(stop);
  return {stops,index,previous:index?stops[index-1]:previousToBranch(day,group)};
 }
 const stops=activeStops(day),index=stops.indexOf(stop);
 return {stops,index,previous:stops[index-1]};
}

function assignTargets(root,stop){
 function bind(element,field,label){
  if(!element)return;
  element.dataset.editField=field;
  element.title='编辑'+label;
  element.tabIndex=0;
  element.setAttribute('role','button');
  element.setAttribute('aria-label','编辑'+label);
 }
 const one=selector=>root.querySelector(selector);
 bind(one('.journey-leg'),'transport','路线');
 bind(one('.journey-meta strong'),stop.timing?'timing.label':'time','时间');
 bind(one('.journey-status'),'progress','实际进度');
 bind(one('.journey-name h3'),'title','地点或安排');
 bind(one('.journey-name small'),'status','安排性质');
 bind(one('.journey-summary'),'description','摘要');
 bind(one('.card-note'),stop.tips?'tips':'cost',stop.tips?'提醒':'参考价');
 bind(one('[data-card-cost]'),'cost','参考价');
 bind(one('.source'),'source','来源');
 bind(one('.preparation'),'#preps','准备事项');
 root.querySelectorAll('.preparation-entry').forEach((entry,i)=>bind(entry,'preparations.'+i+'.title','准备内容'));
 bind(one('.shop-section'),'#shops','逛店顺序');
 bind(one('.journey-top .place-thumb'),'#resource-photos','图片参考');
 bind(one('[data-lens-toggle]'),'#resource-photos','图片参考');
 for(const node of root.querySelectorAll('.card-footer > [data-resource]')){
  const map=node.dataset.resource==='map';
  bind(node,'#resource-'+node.dataset.resource,map?'地图导航':'参考链接');
 }
 for(const node of root.querySelectorAll('.plan-b,[data-view-group]')){
  const id=node.dataset.extensionId||node.dataset.viewGroup;
  const index=stop.extensions?.findIndex(ext=>ext.id===id)??-1;
  bind(node,index<0?'alternative':'extensions.'+index+'.body',index<0?'其他提示':'补充说明与分组');
 }
 bind(one('.parallel-view'),'#extra','同行分组');
 root.querySelectorAll('.shop-list li').forEach((node,index)=>{
  bind(node,'shops.'+index+'.name','店铺');
  bind(node.querySelector('.shop-copy p'),'shops.'+index+'.detail','店铺说明');
  bind(node.querySelector('.shop-map'),'shops.'+index+'.location','店铺地图');
 });
}

export function showCardPreview({day,stop,tripId,onEdit}){
 const {stops,index,previous}=contextFor(day,stop);
 let values={};
 try{values=JSON.parse(localStorage.getItem('schedule:'+tripId+'|'+day.id)||'{}')||{};}catch{}
 const time=stopTimeText(stop,day,values);
 const dialog=document.createElement('dialog');
 dialog.className='card-preview';
 dialog.setAttribute('aria-labelledby','card-preview-title');
 dialog.innerHTML=`<header><div><h2 id="card-preview-title">前台预览</h2>
  <p>按同行者视角展示，点选内容即可编辑。</p></div>
  <button type="button" autofocus>关闭</button></header><div class="preview-canvas"></div>`;
 const root=dialog.querySelector('.preview-canvas').attachShadow({mode:'open'});
 const css=['style','branches','planner','journey','card-preview'];
 root.innerHTML=css.map(name=>`<link rel="stylesheet" href="/${name}.css">`).join('')+
  '<div class="handbook"><div class="journey-list">'+renderStopCard(stop,index,stops,{day,time,previous,editable:false})+'</div></div>';
 root.addEventListener('error',restoreThumbnail,true);
 // All interactions in the preview lead to editing. Keep live actions out of the draft.
 root.querySelector('.journey-fold')?.remove();
 for(const el of root.querySelectorAll('a,button,input,summary,select')){
  el.removeAttribute('href');
  el.tabIndex=-1;
 }
 assignTargets(root,stop);
 function jump(event){
  const target=event.target.closest('[data-edit-field]');
  event.preventDefault();
  if(!target)return;
  dialog.close();
  onEdit(target.dataset.editField);
 }
 root.addEventListener('click',jump);
 root.addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' ')jump(event);
 });
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 dialog.showModal();
}
