import {api,esc,mapUrl,tripPath} from './shared.js';

const main=document.querySelector('#main');
const remote=location.hostname==='go.beike.uno';
const book=remote?'https://trip.beike.uno':'';
const query=new URLSearchParams(location.search);
const publish=query.get('publish');
const article=location.pathname.split('/')[2];
const site=book+'/discover';
document.querySelector('[data-book]').href=book+'/';
document.querySelector('[data-publish]').href=site+'?publish=choose';
const title=g=>g.destination+' · '+g.style;
const cover=g=>{
 if(g.image)return g.image;
 const label=g.destination+g.cities.join('');
 const place=/北海道|札幌|美瑛|旭川|小樽/.test(label)?'cover':/大阪|神户/.test(label)?'osaka':/东京/.test(label)?'tokyo':'drive';
 return '/assets/places/'+place+'.jpg';
};
const info=g=>g.count+' 天 · '+g.total+' 个地点'+(g.meals?' · '+g.meals+' 处餐饮':'');
const login=path=>book+'/login?next='+encodeURIComponent(path);
const post=(session,method='POST',data={})=>({method,headers:{'X-CSRF-Token':session.csrf,'Content-Type':'application/json'},body:JSON.stringify(data)});
const arrow='<span aria-hidden="true">↗</span>';
const back='<a class="back" href="/discover">← 发现攻略</a>';
const box=document.querySelector('#lightbox');
box.addEventListener('click',()=>box.close());
main.addEventListener('click',e=>{
 const img=e.target.closest('[data-zoom]');
 if(!img)return;
 box.querySelector('img').src=img.querySelector('img').src;
 box.showModal();
});
function card(g,index){
 const towns=g.cities.filter(c=>c!==g.destination);
 return `<a href="${site}/${g.id}" class="card">
  <div class="picture"><img loading="${index<3?'eager':'lazy'}" src="${esc(cover(g))}" alt=""><span>${g.sample?'示例路线':'社区攻略'}</span></div>
  <div class="body"><small>${esc(info(g))}</small><h3>${esc(title(g))} ${arrow}</h3>
  <p>${esc((towns.length>1?towns:g.places).slice(0,4).join(' → '))}</p>
  ${g.sample?'':'<small>'+g.copies+' 人已复制</small>'}</div></a>`;
}
async function browse(){
 const {guides}=await api('/api/guides');
 const tabs=['全部','1 天','2–3 天','4 天以上','含餐饮'];
 main.innerHTML=`<section class="hero">
  <div><div class="eyebrow">BEIKE TRIP &nbsp; / &nbsp; 发现攻略</div>
  <h1>下一站，去哪儿？</h1><p>挑一条喜欢的路线，复制到自己的旅行手册。</p>
  <label class="search"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
  <input type="search" placeholder="搜索目的地、景点或餐厅" aria-label="搜索公开攻略"></label></div>
  <a href="${site}/snow">北海道 · 雪景与运河 ${arrow}</a>
 </section>
 <div class="filters"><h2>探索路线</h2><div>${tabs.map((t,i)=>`<button data-filter="${i}" aria-pressed="${!i}">${t}</button>`).join('')}</div></div>
 <section class="grid" aria-live="polite"></section>
 <aside class="invite"><div><h2>分享你走过的路线</h2><p>MiMo 先整理景点和餐饮，由你决定哪些内容可以公开。</p></div><a class="button" href="${site}?publish=choose">从我的旅行生成 ${arrow}</a></aside>`;
 let filter=0;
 const input=main.querySelector('input');
 const normalize=s=>s.normalize('NFKC').toLowerCase().trim();
 function show(){
  const words=normalize(input.value).split(/\s+/);
  const matches=guides.filter(g=>{
   const text=normalize([title(g),...g.cities,...g.places].join(' '));
   return words.every(w=>text.includes(w))&&[true,g.count===1,g.count>=2&&g.count<=3,g.count>=4,g.meals>0][filter];
  });
  main.querySelector('.grid').innerHTML=matches.map(card).join('')||'<p class="empty">没找到对应路线。试试其他地名，或切换到「全部」。</p>';
 }
 input.addEventListener('input',show);
 const buttons=main.querySelectorAll('[data-filter]');
 for(const b of buttons)b.onclick=()=>{filter=Number(b.dataset.filter);for(const el of buttons)el.setAttribute('aria-pressed',el===b);show();};
 show();
}

function route(day,i){
 return `<section class="route"><h2><small>DAY ${String(i+1).padStart(2,'0')}</small>${esc(day.city||'沿途景点')}</h2>
  <ol>${day.stops.map((s,n)=>{
   const place=[day.city,s.name].filter(Boolean).join(' ');
   const previous=day.stops[n-1];
   const path=previous?'https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent([day.city,previous.name].join(' '))+'&destination='+encodeURIComponent(place):'';
   return `<li><span class="pin">${n+1}</span><div>
    <h3>${esc(s.name)} <small class="tag">${s.type}</small></h3>
    <div class="links"><a target="_blank" rel="noopener noreferrer" href="${esc(mapUrl(place))}">地点 ${arrow}</a>
    ${path?`<a target="_blank" rel="noopener noreferrer" href="${esc(path)}">从上一站出发 ${arrow}</a>`:''}
    ${s.url?`<a target="_blank" rel="noopener noreferrer nofollow" href="${esc(s.url)}">${esc(new URL(s.url).hostname)} ${arrow}</a>`:''}</div>
    ${s.photos.map(url=>zoom(url)).join('')}</div></li>`;
  }).join('')}</ol></section>`;
}
function zoom(url){
 return `<button type="button" data-zoom aria-label="放大图片"><img src="${esc(url)}" alt="" loading="lazy"></button>`;
}
async function readGuide(id){
 const [g,session]=await Promise.all([api('/api/guides/'+id),remote?null:api('/api/session')]);
 document.title=title(g)+' · 贝克旅行';
 const path='/discover/'+id;
 main.innerHTML=back+`<section class="hero small"><img src="${esc(cover(g))}" alt=""><div>
  <div class="eyebrow">${g.sample?'示例路线':'社区攻略'}</div><h1>${esc(title(g))}</h1><p>${info(g)}</p></div></section>
 <div class="columns"><div>${g.days.map(route).join('')}</div>
 <aside class="panel copy"><h2>把路线变成你的行程</h2>
 <p>复制后可自由增删站点、安排时间。往返交通和住宿由你添加。</p>
 ${session?.authenticated?`<form><label>游玩首日（可后填）<input type="date" name="date"></label><button class="blue">复制到我的旅行</button></form>`:
 `<a class="button blue" href="${remote?book+path:login(path)}">${remote?'打开手册复制':'登录后复制路线'}</a>`}
 <button data-copy>复制攻略链接</button><p role="status"></p></aside></div>`;
 const status=main.querySelector('[role=status]');
 main.querySelector('[data-copy]').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.href);status.textContent='已复制攻略链接。';}
  catch{status.textContent=location.href;}
 };
 const form=main.querySelector('form');
 if(form)form.onsubmit=async e=>{
  e.preventDefault();
  const button=form.querySelector('button');
  button.disabled=true;
  try{
   const result=await api('/api/guides/'+id+'/use',post(session,'POST',{startDate:form.elements.date.value}));
   location.href=tripPath(result.id);
  }catch(error){button.disabled=false;status.textContent=error.message;}
 };
}

async function manage(id){
 if(remote){location.replace(site+'?publish='+encodeURIComponent(id));return;}
 const session=await api('/api/session');
 if(!session.authenticated){location.replace(login('/discover?publish='+encodeURIComponent(id)));return;}
 const trips=(await api('/api/trips')).trips.filter(t=>t.permission==='owner');
 document.title='发布公开攻略 · 贝克旅行';
 main.innerHTML=back+`<section class="manager"><h1>发布公开攻略</h1><p>只发布核对过的路线副本。原行程和同行权限保持不变。</p><div id="studio" class="panel"></div></section>`;
 const studio=document.querySelector('#studio');
 const source=trips.find(t=>t.id===id);
 if(!source){
  studio.innerHTML='<h2>从哪趟旅行开始？</h2><p>只能发布自己创建的旅行。</p>'+trips.map(t=>`<a class="pick" href="/discover?publish=${encodeURIComponent(t.id)}">${esc(t.title)} <small>${t.days} 天　→</small></a>`).join('')+
   '<a class="pick" href="/">返回我的旅行 →</a>';
  return;
 }
 const url='/api/trips/'+id+'/guide';
 const {published,changed,styles}=await api(url);
 studio.innerHTML=`<a class="switch" href="/discover?publish=choose">换一趟</a><small>仅你可见的原行程</small><h2>${esc(source.title)}</h2>
 ${published?`<div class="live"><strong>已公开 · ${esc(title(published))}</strong>
 <p>${published.copies} 人已复制。${changed?'原行程有改动，公开版保持上次发布的内容。':''}</p>
 <a href="/discover/${published.id}">查看公开版 ↗</a> <button data-remove>撤下攻略</button></div>`:''}
 <p>MiMo 会核对目的地、城市、候选地点与用餐类别。分支优先采用已选路线，否则采用首选方案。</p>
 <p>自动过滤出发前安排、航班与住宿。预订、票券、聊天和私人备注不会导入。请复核地点，参考图和外链需单独勾选。</p>
 <button class="blue" data-draft>${published?'重新整理公开版':'用 MiMo 整理公开版'}</button><p role="status"></p>`;
 const remove=studio.querySelector('[data-remove]');
 const start=studio.querySelector('[data-draft]'),status=studio.querySelector('[role=status]');
 if(remove)remove.onclick=async()=>{
  if(!confirm('撤下后公开链接将失效。其他人已复制的独立行程会保留。'))return;
  remove.disabled=start.disabled=true;
  try{await api(url,post(session,'DELETE'));location.reload();}
  catch(error){status.textContent=error.message;remove.disabled=start.disabled=false;}
 };
 start.onclick=async()=>{
  start.disabled=true;
  if(remove)remove.disabled=true;
  status.textContent='正在筛选适合公开的站点…';
  try{
   const {job}=await api(url+'/draft',post(session));
   for(;;){
    const response=await api(url+'/draft/'+job);
    if(!response.running){review(studio,response.draft,styles,session,url,job,published);return;}
    status.textContent='MiMo 正在整理…'+(response.total?' 已处理 '+response.done+' / '+response.total+' 个候选地点':'');
    await new Promise(resolve=>setTimeout(resolve,2200));
   }
  }catch(error){status.textContent=error.message;start.disabled=false;if(remove)remove.disabled=false;}
 };
}
function review(studio,draft,styles,session,url,job,published){
 studio.innerHTML=`<small>仅自己可见 · 第一步</small><h2>核对公开内容</h2>
 <p>取消勾选即可移除地点。请特别检查人名、住址、照片中的人脸、票据、二维码及链接内容。请仅选取你有权公开的照片。</p>
 <div class="style-choice"><strong>${esc(draft.destination)} · </strong><select aria-label="攻略主题">${styles.map(t=>'<option>'+t+'</option>').join('')}</select></div>
 ${draft.days.map(day=>`<section class="review-day"><h3>原行程第 ${day.index} 天　${esc(day.city)}</h3>
  ${day.stops.map(s=>`<div class="point" data-key="${s.key}">
   <label><input type="checkbox" checked data-keep>${esc(s.name)} <small>${s.type}</small></label>
   <div class="extras">
   ${s.url?`<label><input type="checkbox" data-link>保留链接 <a target="_blank" rel="noopener noreferrer" href="${esc(s.url)}">${esc(s.url)} ↗</a></label>`:''}
   ${s.photos.map((id,i)=>`<span>${zoom('/api/photos/'+id)}<label><input type="checkbox" data-photo="${i}">公开此图</label></span>`).join('')}
   </div></div>`).join('')}</section>`).join('')}
 <button class="blue" data-preview>查看发布预览</button><p role="status"></p>`;
 const status=studio.querySelector('[role=status]');
 const preview=document.createElement('section');
 preview.className='panel';
 studio.after(preview);
 preview.hidden=true;
 studio.querySelector('[data-preview]').onclick=()=>{
  const keep=[...studio.querySelectorAll('[data-key]')].filter(row=>row.querySelector('[data-keep]').checked).map(row=>({
   key:Number(row.dataset.key),link:!!row.querySelector('[data-link]')?.checked,
   photos:[...row.querySelectorAll('[data-photo]:checked')].map(el=>Number(el.dataset.photo))
  }));
  if(!keep.length){status.textContent='至少保留一个地点。';return;}
  if(keep.reduce((n,r)=>n+r.photos.length,0)>12){status.textContent='最多选择 12 张参考图。';return;}
  const style=studio.querySelector('select').value;
  const days=draft.days.map(d=>({city:d.city,stops:d.stops.flatMap(s=>{
   const pick=keep.find(row=>row.key===s.key);
   return pick?[{...s,url:pick.link?s.url:'',photos:pick.photos.map(index=>'/api/photos/'+s.photos[index])}]:[];
  })})).filter(d=>d.stops.length);
  studio.hidden=true;
  preview.hidden=false;
  preview.innerHTML=`<small>访客视角 · 尚未发布</small><h2>${esc(draft.destination)} · ${style}</h2>
  ${days.map(route).join('')}
  <form><label><input type="checkbox" required>我已核对以上内容，确认任何人都能查看，登录用户可以复制。撤下后已复制的行程仍将保留。</label>
  <div class="actions"><button type="button" data-back>返回修改</button>
  <button class="blue">${published?'更新公开版':'确认公开发布'}</button></div><p role="status"></p></form>`;
  preview.scrollIntoView({block:'start'});
  preview.querySelector('[data-back]').onclick=()=>{preview.hidden=true;studio.hidden=false;studio.scrollIntoView({block:'start'});};
  preview.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   const actions=preview.querySelectorAll('button');
   for(const b of actions)b.disabled=true;
   try{
    const result=await api(url,post(session,'PUT',{keep,job,style,confirm:true}));
    location.replace('/discover/'+result.id);
   }catch(error){
    preview.querySelector('[role=status]').textContent=error.message;
    for(const b of actions)b.disabled=false;
   }
  };
 };
}
try{
 if(article)await readGuide(article);
 else if(publish)await manage(publish);
 else await browse();
}catch(error){
 main.innerHTML=back+'<section class="panel"><h2>暂时无法打开</h2><p role="alert">'+esc(error.message)+'</p><a href="/discover">返回攻略首页</a></section>';
}
