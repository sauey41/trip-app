import {esc} from './shared.js';
import {branchNoteParts,routePriority} from './branches.js';

function decisionLinkEditor(path,links,field){
 return `<div class="decision-link-stack">${(links||[]).map((_,index)=>{
  const link=path+'.decisionLinks.'+index;
  return `<div class="decision-link-row"><strong>链接 ${index+1}</strong><div class="form-grid decision-link-fields">
   ${field(link+'.title','按钮显示文字')}${field(link+'.url','打开的网址','url')}
  </div><button type="button" class="small danger" data-action="remove-decision-link" data-path="${path}" data-index="${index}">移除链接</button></div>`;
 }).join('')}<button type="button" class="small" data-action="add-decision-link" data-path="${path}">＋ 添加链接</button></div>`;
}

function editorHeading(path,value,fallback){
 return `<strong data-branch-heading="${path}" data-fallback="${fallback}">${esc(value||fallback)}</strong>`;
}

function checkEditor(group,path,field){
 const common=group.decisionLinks||[];
 return `<section class="branch-admin-section">
 <h3>选择前确认</h3><p class="helper">先写要确认的事。有具体提示或网页时，再填到同一条下面。</p>
 <details class="branch-admin-subsection" data-id="${esc(group.id)}-common">
  <summary>共用参考链接 <small>${common.length?`${common.length} 条`:'可选'}</small></summary>
  <p class="helper">多个确认项都要用到的网页，例如当地道路公告，会显示在清单前。</p>
  ${decisionLinkEditor(path,common,field)}
 </details>
 ${(group.preparations||[]).map((item,index)=>{
  const p=path+'.preparations.'+index,links=item.decisionLinks||[];
  return `<details class="branch-admin-card branch-check-editor" data-id="${esc(item.id)}">
   <summary><span class="branch-admin-number">确认 ${index+1}</span><span class="branch-admin-summary-text">
    ${editorHeading(p+'.title',item.title,'待填写确认事项')}
    ${links.length?`<small>${links.length} 条参考链接</small>`:''}
   </span><span class="branch-admin-state" data-check-state>${item.done?'已确认':'待确认'}</span></summary>
   <div class="branch-admin-card-body">
    <div class="branch-check-main">${field(p+'.title','要确认什么')}${field(p+'.done','标为已确认','checkbox')}</div>
    <details class="branch-admin-subsection branch-check-materials" data-id="${esc(item.id)}-materials">
     <summary>补充信息 <small>${esc([item.detail?'文字提示':'',links.length?links.length+' 条链接':''].filter(Boolean).join(' · ')||'可选')}</small></summary>
     ${field(p+'.detail','文字提示','textarea')}
     ${decisionLinkEditor(p,links,field)}
    </details>
    <button type="button" class="small danger" data-action="remove-prep" data-path="${path}" data-index="${index}">删除确认项</button>
   <div class="item-close-row"><button type="button" class="small" data-collapse-edit>收起 ↑</button></div></div>
  </details>`;
 }).join('')}
 <button type="button" class="small branch-add" data-action="add-branch-check" data-path="${path}">＋ 添加确认项</button>
 </section>`;
}

function optionEditor(day,group,path,option,index,assigned,field){
 const p=path+'.options.'+index;
 const priority=routePriority(group,option);
 const stops=day.stops.filter(s=>option.stopIds.includes(s.id));
 const available=day.stops.filter(s=>!assigned.has(s.id)||option.stopIds.includes(s.id));
 return `<details class="branch-admin-card branch-option-editor" data-id="${esc(option.id)}">
 <summary><span class="branch-admin-number ${priority==='优先项'?'branch-admin-primary':''}">方案 ${index+1}</span>
 <span class="branch-admin-summary-text">${editorHeading(p+'.title',option.title,'待填写方案名称')}<small>${esc([priority,stops.length?`${stops.length} 站`:'直接进入共同安排'].filter(Boolean).join(' · '))}</small></span>
 ${group.selectedOptionId===option.id?'<span class="branch-admin-state">前台已采用</span>':''}</summary>
 <div class="branch-admin-card-body">
  <div class="form-grid">${field(p+'.title','方案名称')}${field(p+'.condition','什么情况下选这个方案','textarea')}</div>
  <div class="branch-materials"><h4>这个方案的站点</h4>
   ${stops.length?`<ul class="branch-admin-stops">${stops.map(s=>`<li><span><time>${esc(s.time||'待定')}</time>${esc(s.title)}</span><button type="button" class="small" data-edit-branch-stop="${esc(s.id)}">编辑此站</button></li>`).join('')}</ul>`:'<p class="helper">没有站点时，采用此方案会直接进入共同安排。</p>'}
   <details class="branch-admin-subsection" data-id="${esc(option.id)}-stops">
    <summary>调整包含的站点</summary>
    <p class="helper">每个站点只属于一个方案。需要新建的站点可在当天行程里先添加。</p>
    <div class="branch-node-choices">${available.map(s=>`<label class="check-label"><input type="checkbox" data-route-stop="${p}" value="${esc(s.id)}" ${option.stopIds.includes(s.id)?'checked':''}><span>${esc(s.time||'待定')} · ${esc(s.title)}</span></label>`).join('')||'<p class="helper">暂无可分配的站点。</p>'}</div>
   </details>
  </div>
  ${group.options.length>2?`<button type="button" class="small danger" data-action="remove-route-option" data-path="${path}" data-index="${index}">移除此方案</button>`:''}
 <div class="item-close-row"><button type="button" class="small" data-collapse-edit>收起 ↑</button></div></div></details>`;
}

function noteField(path,part,label,value,example){
 const control=part==='next'
  ? `<textarea data-branch-note="${part}" data-path="${path}" maxlength="500" rows="2" placeholder="${esc(example)}">${esc(value)}</textarea>`
  : `<input data-branch-note="${part}" data-path="${path}" maxlength="500" value="${esc(value)}" placeholder="${esc(example)}">`;
 return `<label class="${part==='next'?'full':''}">${label}${control}</label>`;
}

export function branchEditor(day,dayIndex,field){
 const base='days.'+dayIndex,groups=day.routeGroups||[];
 const assigned=new Set(groups.flatMap(g=>g.options.flatMap(o=>o.stopIds)));
 return `<section class="panel branch-admin"><div class="panel-head"><h2>分支与可选路线</h2><button type="button" data-action="add-route-group" data-path="${base}">＋ 新建分支</button></div>
 ${groups.length?'':'<p class="helper">遇到需要二选一或可以跳过的一段时，建立一个分支。</p>'}
 ${groups.map((group,index)=>{
  const p=base+'.routeGroups.'+index;
  const chosen=group.options.find(o=>o.id===group.selectedOptionId);
  const {timing,next}=branchNoteParts(group.mergeNote);
  return `<details class="item branch-admin-group" data-id="${esc(group.id)}">
   <summary><span class="index">${esc(group.time||'待定')}</span><div>${editorHeading(p+'.title',group.title,'未命名分支')}<span class="meta">${group.preparations?.length||0} 项确认 · ${group.options.length} 个方案 · ${chosen?'采用 '+esc(chosen.title):'等同行者选择'}</span></div></summary>
   <div class="item-body branch-admin-body">
    ${checkEditor(group,p,field)}
    <section class="branch-admin-section"><h3>可选方案</h3><p class="helper">写清各方案的适用条件，再分配站点。展开对应站点可以修改路线、提醒和准备事项。</p>
     ${group.options.map((option,i)=>optionEditor(day,group,p,option,i,assigned,field)).join('')}
     <button type="button" class="small branch-add" data-action="add-route-option" data-path="${p}" ${group.options.length>=6?'disabled':''}>＋ 添加方案</button>
    </section>
    <section class="branch-admin-section">
     <h3>会合与下一站 <small>可选</small></h3>
     <p class="helper">两条路线走完后需要一起行动时，写下会合地点、时间或下一站。各自结束或已有说明时可留空。</p>
     ${noteField(p+'.mergeNote','next','方案结束后怎么走',next,'例如 13:00 在旭川站东口会合。')}
    </section>
    <details class="branch-admin-subsection branch-admin-settings" data-id="${esc(group.id)}-settings">
     <summary>分支设置 <small>标题、时间和采用状态</small></summary>
     <div class="form-grid">${field(p+'.title','这段选择叫什么')}${field(p+'.time','几点作决定','time')}
      ${noteField(p+'.mergeNote','timing','什么情况下开始作决定（可选）',timing,'例如取车后、离开机场前。')}
      ${group.timeLabel!==undefined?field(p+'.timeLabel','前台显示的时间说明'):''}
      <label>选择方式<select data-path="${p}.kind"><option value="choice" ${group.kind==='choice'?'selected':''}>从几个方案中选一个</option><option value="optional" ${group.kind==='optional'?'selected':''}>这段行程可以跳过</option></select></label>
      <label class="full">前台已采用的方案<select data-path="${p}.selectedOptionId"><option value="">留给同行者选择</option>${group.options.map(o=>`<option value="${esc(o.id)}" ${o.id===group.selectedOptionId?'selected':''}>${esc(o.title)}</option>`).join('')}</select></label>
     </div>
     <p class="helper">在这里选定并保存，会切换所有同行者看到的路线。</p>
     <button type="button" class="small danger" data-action="remove-route-group" data-path="${base}" data-index="${index}">取消分组，站点回到共同安排</button>
    </details>
   <div class="item-close-row"><button type="button" class="small" data-collapse-edit>收起 ↑</button></div></div></details>`;
 }).join('')}</section>`;
}
