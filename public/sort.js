// The handbook and the editor share the same insertion and auto-scroll behaviour.
// Only the editor's draft changes on drop. Escape / lost capture never commit.
export function wireSort(root,{start,drop}){
 let drag;
 function paint(){
  const {rows,from,y,ghost,x}=drag;
  const boxes=rows.map(row=>row.getBoundingClientRect());
  const index=boxes.findIndex(box=>y<box.bottom);
  const to=index<0?rows.length-1:index;
  if(to!==drag.to){
   rows[drag.to].classList.remove('insert-before','insert-after');
   drag.to=to;
   if(to!==from)rows[to].classList.add(to<from?'insert-before':'insert-after');
  }
  ghost.style.left=Math.max(8,Math.min(innerWidth-ghost.offsetWidth-8,x-22))+'px';
  ghost.style.top=Math.max(4,Math.min(innerHeight-ghost.offsetHeight-4,y-ghost.offsetHeight-10))+'px';
 }
 function scrollFrame(){
  const {scroll,y,row}=drag;
  if(!row.isConnected){end(false);return;}
  const {top,bottom}=scroll===document.scrollingElement
   ?{top:document.querySelector('.days')?.getBoundingClientRect().bottom||0,bottom:innerHeight-70}
   :scroll.getBoundingClientRect();
  const speed=Math.min(14,Math.max(-14,Math.max(0,y-bottom+44)-Math.max(0,top+44-y)));
  if(speed){scroll.scrollTop+=speed;paint();}
  drag.frame=requestAnimationFrame(scrollFrame);
 }
 function end(commit){
  if(!drag)return;
  const {rows,row,ghost,frame,from,to,id}=drag;
  drag=null;
  cancelAnimationFrame(frame);
  if(row.hasPointerCapture(id))row.releasePointerCapture(id);
  if(!ghost)return;
  ghost.remove();
  row.classList.remove('moving-row');
  rows[to].classList.remove('insert-before','insert-after');
  if(commit&&from!==to&&row.isConnected)drop({from,to,row});
 }
 root.addEventListener('pointerdown',event=>{
  if(drag||!event.isPrimary||event.button!==0)return;
  const target=start(event);
  if(!target||target.rows.length<2)return;
  const from=target.rows.indexOf(target.row);
  if(from<0)return;
  event.preventDefault();
  drag={...target,from,to:from,id:event.pointerId,startY:event.clientY};
  target.row.setPointerCapture(event.pointerId);
 });
 root.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  const {row,startY}=drag;
  if(!drag.ghost){
   if(Math.abs(event.clientY-startY)<5)return;
   const ghost=document.createElement('div');
   ghost.className='sort-ghost';
   ghost.setAttribute('aria-hidden','true');
   ghost.textContent=row.querySelector('h3,.plan-stop-main strong,:scope > strong,summary')?.textContent||'移动行程';
   (row.closest('dialog')||document.body).append(ghost);
   row.classList.add('moving-row');
   drag.ghost=ghost;
   drag.frame=requestAnimationFrame(scrollFrame);
  }
  drag.x=event.clientX;drag.y=event.clientY;paint();
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture']){
  root.addEventListener(type,event=>{
   if(event.pointerId===drag?.id)end(type==='pointerup');
  });
 }
 window.addEventListener('blur',()=>end(false));
 window.addEventListener('keydown',event=>{
  if(drag&&event.key==='Escape'){event.preventDefault();end(false);}
 });
 return ()=>end(false);
}
