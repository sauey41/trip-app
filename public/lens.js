import {api,esc,showsResource} from './shared.js';

// Only licensed public examples belong in this catalogue. Trip photos stay on the
// individual stop and always go through the authenticated media endpoint.
const station=[
 ['snow','雪中站台','从站厅一侧沿顶棚取景，让站台边线引向远处的雪景。'],
 ['south','南口立面','竖拍保留站名和前景积雪，用玻璃幕墙的竖线把画面拉高。'],
 ['train','夜间列车','在安全线内斜拍车头，让车窗的灯光向画面深处延伸。'],
 ['hall','木色站厅','对准大厅中轴，让天花灯带和地面纹理在远端汇合。']
].map(([key,name,tip])=>({src:'/assets/places/lens'+key+'.jpg',name,tip,credit:'/credits#lens'+key}));
export function recommendations(stop){
 const name=String(stop.location||'').split(/[|｜]/)[0].trim();
 const title=String(stop.title||'').split(/[（(]/)[0].trim();
 const matches=re=>re.test(name)||re.test(title);
 if(matches(/^(?:JR\s*)?(?:旭川[站駅]|Asahikawa Station)(?:[南北]口)?$/i))return {label:'旭川站',items:station};
 if(matches(/^(ホテルメイツ旭川|Hotel Mates Asahikawa)$/i)&&
   !/返程|返回|退房|离开|出发/.test(stop.title))return {label:'周边 · 旭川站',items:station};
 return {items:[]};
}

const camera='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>';
const previewLimit=4;
function album(stop){
 const nearby=recommendations(stop);
 const own=(stop.photos||[]).map(p=>({name:p.caption||'行程图片',src:'/api/photos/'+encodeURIComponent(p.id)}));
 const title=[own.length?'同行分享':'',nearby.label].filter(Boolean).join(' · ');
 return {title,items:[...own,...nearby.items]};
}
function preview(title,items,id){
 if(!items.length)return '';
 const more=items.length-previewLimit;
 const tiles=items.slice(0,previewLimit).map((item,i)=>{
  const extra=i===previewLimit-1&&more>0;
  const label=extra?`查看第 ${i+1} 张及其余 ${more} 张照片`:'查看'+item.name+'大图';
  return `<button type="button" data-lens-picture="${i}" aria-label="${esc(label)}"><img loading="lazy" src="${esc(item.src)}" alt="${esc(item.name)}">${extra?`<span class="lens-more" aria-hidden="true">+${more}</span>`:''}</button>`;
 });
 return `<section><h4>${esc(title)}</h4><div class="lens-grid" data-lens-stop="${id}">${tiles.join('')}</div></section>`;
}
export function photoStrip(stop,editable){
 if(!showsResource(stop,'photos'))return {};
 const {title,items}=album(stop),count=items.length;
 if(!count&&!editable)return {};
 const stack=items.slice(0,3).map(p=>`<img src="${esc(p.src)}" alt="" loading="lazy">`).join('');
 const id=esc(stop.id);
 const toggle=`<button type="button" class="${count?'lens-toggle':'card-action'}" data-lens-toggle aria-expanded="false" aria-controls="lens-${id}">${camera}${count?'图片参考':'添加参考图片'}${count?`<span aria-hidden="true">${stack}</span><small>${count} 张</small>`:''}</button>`;
 const panel=`<div class="lens-content" id="lens-${id}" hidden>
   ${preview(title,items,id)}
   ${editable?`<div class="lens-upload"><button type="button" data-lens-add>＋ 上传照片</button>
    <input type="file" hidden multiple accept="image/jpeg,image/png" data-lens-input="${id}">
    <span role="status">本次旅行的同行者可见</span></div>`:''}
  </div>`;
 return count?{gallery:'<section class="lens">'+toggle+panel+'</section>'}:{action:toggle+panel};
}

export function wirePhotos(content,getContext,onSaved){
 const viewer=document.createElement('dialog');
 viewer.className='lens-viewer';
 viewer.setAttribute('aria-label','图片参考');
 viewer.innerHTML=`<header><strong></strong><button type="button" data-close>关闭 ×</button></header>
 <img alt=""><p></p><footer><button type="button" data-prev aria-label="上一张">‹</button>
 <span aria-live="polite"></span><a target="_blank" rel="noopener">图片来源 ↗</a>
 <button type="button" data-next aria-label="下一张">›</button></footer>`;
 document.body.append(viewer);
 let pictures=[],index=0,start;
 const photo=viewer.querySelector('img'),credit=viewer.querySelector('a');
 function show(i){
  index=(i+pictures.length)%pictures.length;
  const item=pictures[index];
  photo.src=item.src;photo.alt=item.name;
  viewer.querySelector('strong').textContent=item.name;
  viewer.querySelector('p').textContent=item.tip||'';
  viewer.querySelector('span').textContent=(index+1)+' / '+pictures.length;
  credit.hidden=!item.credit;
  if(item.credit)credit.href=item.credit;
  else credit.removeAttribute('href');
  for(const btn of viewer.querySelectorAll('footer button'))btn.disabled=pictures.length===1;
 }
 viewer.addEventListener('click',e=>{
  if(e.target===viewer||e.target.closest('[data-close]'))viewer.close();
  if(e.target.closest('[data-prev]'))show(index-1);
  if(e.target.closest('[data-next]'))show(index+1);
 });
 viewer.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1));}
 });
 photo.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;},{passive:true});
 photo.addEventListener('touchend',e=>{
  if(!start)return;
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4)show(index+(dx<0?1:-1));
  start=null;
 });
 viewer.addEventListener('close',()=>{pictures=[];photo.removeAttribute('src');});
 content.addEventListener('click',e=>{
  const toggle=e.target.closest('[data-lens-toggle]');
  if(toggle){
   const panel=toggle.nextElementSibling;
   panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));
  }
  const button=e.target.closest('[data-lens-picture]');
  if(button){
   const {trip,dayIndex}=getContext();
   const id=button.closest('[data-lens-stop]').dataset.lensStop;
   const stop=trip.days[dayIndex]?.stops.find(s=>s.id===id);
   if(!stop)return;
   pictures=album(stop).items;
   if(!pictures.length)return;
   show(Number(button.dataset.lensPicture));viewer.showModal();
  }
  e.target.closest('[data-lens-add]')?.nextElementSibling.click();
 });
 content.addEventListener('change',async e=>{
  const input=e.target.closest('[data-lens-input]');
  if(!input||!input.files.length||input.disabled)return;
  const files=[...input.files],id=input.dataset.lensInput,ctx=getContext();
  const draft=structuredClone(ctx.trip),stop=draft.days[ctx.dayIndex].stops.find(s=>s.id===id);
  const status=input.nextElementSibling,add=input.previousElementSibling;
  input.value='';input.disabled=add.disabled=true;
  try{
   stop.photos??=[];
   if(stop.photos.length+files.length>20)throw Error('每站最多上传 20 张图片。');
   if(files.some(f=>!['image/jpeg','image/png'].includes(f.type)||f.size>12*1024*1024))
    throw Error('请选择单张不超过 12 MB 的 JPG 或 PNG。');
   const headers={'X-CSRF-Token':ctx.csrf};
   for(const [i,f] of files.entries()){
    status.textContent='正在上传 '+(i+1)+' / '+files.length;
    const asset=await api('/api/attachments?trip='+encodeURIComponent(ctx.id),{method:'POST',headers:{...headers,'X-File-Name':encodeURIComponent(f.name)},body:f});
    if(asset.id.endsWith('.pdf'))throw Error('仅支持图片。');
    stop.photos.push({...asset,caption:''});
   }
   const result=await api('/api/trips/'+ctx.id,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({revision:ctx.revision,trip:draft})});
   onSaved(ctx,result,id);
  }catch(err){status.textContent=err.status===409?'行程已更新，请刷新后重新上传。':err.message;}
  finally{input.disabled=add.disabled=false;}
 });
}
