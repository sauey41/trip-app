import {createTripFinder} from './trip-finder.js';
import {showCardPreview} from './card-preview.js';
import {isResourceBucket,stopResourceRows,automaticStopMap,writeStopResourceRows} from './reading.js';
import {importGuide,guideAction,previewDetails,localSource,hasHeader,inspectionPanel} from './import-guide.js';
import {googlePlaceLink} from './place-links.js';
import {activeStops,branchNoteParts} from './branches.js';
import {branchEditor} from './admin-branches.js';
import {api,requireSession,compareBookingTime,esc,safeUrl,showsResource,labels,downloadJson,tripPath,accountLabel} from './shared.js';
import {pruneRouteGroups,copyDayWithBranches} from './branches.js';
import {mergeTrips} from './merge.js';
import {planPartialUpdate} from './partial-update.js';
import {preparationRows,pendingPreparationCount} from './preparations.js';
import {wireAttachmentPreview} from './preview.js';
import {createAccountUI} from './account.js';
import {ownsRecord,recordVisibilityLabel,visibilityLabels} from './record-privacy.js';
import {applyTripTheme,themePresets,normalizeTheme,resolveTheme,themePalette} from './theme.js';
applyTripTheme();
let participants=[],trip,tripId,tripPermission,tripList=[],revision=0,session,section='overview',dayIndex=0,dirty=false,version=0,saving=false,attachmentTarget=null,photoTarget=null,updateState=null,updateTimer=null,aiSettings=null,aiPreview=null,aiSource='',aiLink='',partialDate='',partialStart='',partialEnd='',partialMode='add',partialSource='',partialPreview=null,partialPlan=null,users=[],shareState=null,memory=null,memoryDirty=false,backupState=null;
const editor=document.querySelector('#editor'),message=document.querySelector('#message'),saveButton=document.querySelector('#save');
const sections=[['trips','全部旅行'],['overview','旅行概览'],['days','每日行程'],['partial','局部更新'],['bookings','预订'],['tickets','票券'],['checklist','待办管理'],['ai','AI 整理行程'],['memories','旅行回忆'],['sharing','行程分享'],['users','成员管理'],['backup','备份与迁移'],['updates','系统更新']];
const visibleSections=()=>session?.role==='owner'?sections.filter(([id])=>!['sharing','memories'].includes(id)||tripPermission==='owner'):sections.filter(([id])=>['trips','overview','days','bookings','tickets','checklist','ai','partial'].includes(id)||(id==='sharing'&&tripPermission==='owner'));
function sharingForm(){if(!shareState)return '<section class="panel">正在加载分享设置…</section>';const assigned=new Set(shareState.shares.map(s=>s.userId)),available=shareState.eligible.filter(u=>!assigned.has(u.id));return `<section class="panel"><h2>分享「${esc(trip.title)}」</h2><p><a href="${esc(tripPath(tripId))}#share" target="_blank" rel="noopener">管理同行人、邀请链接与加入申请 ↗</a></p><p class="muted">只分享当前这趟旅行。每日行程共享；预订、票券及附件默认仅上传者可见，可逐项授权同行者。可修改成员可编辑公共行程、上传自己的资料并使用 AI 对话。权限可随时调整或撤销。旅行链接：<a href="${esc(tripPath(tripId))}" target="_blank" rel="noopener">${esc(location.origin+tripPath(tripId))}</a></p><div class="share-new"><label>选择已批准成员<select id="share-user" ${available.length?'':'disabled'}><option value="">请选择同行者</option>${available.length?available.map(u=>`<option value="${esc(u.id)}">${esc(accountLabel(u))}</option>`).join(''):'<option value="">暂无可选成员</option>'}</select></label><label>授予权限<select id="share-permission"><option value="view">仅查看</option><option value="edit">可修改</option></select></label><button class="primary" data-action="grant-share" ${available.length?'':'disabled'}>分享旅行</button></div>${available.length?'':'<p class="helper">暂无其他常用同行人。可从上方入口按用户名查找或生成邀请链接。</p>'}</section><section class="panel"><h2>已分享成员 · ${shareState.shares.length}</h2><div class="account-list">${shareState.shares.map(s=>`<div class="account-row share-row"><div><strong>${esc(accountLabel(s))}</strong><small>更新于 ${esc(new Date(s.updatedAt).toLocaleString('zh-CN'))}</small></div><div class="share-row-actions"><select data-share-level="${esc(s.userId)}" aria-label="${esc(accountLabel(s))}的分享权限"><option value="view" ${s.permission==='view'?'selected':''}>仅查看</option><option value="edit" ${s.permission==='edit'?'selected':''}>可修改</option></select><button data-action="change-share" data-id="${esc(s.userId)}">保存权限</button><button class="danger" data-action="remove-share" data-id="${esc(s.userId)}">撤销</button></div></div>`).join('')||'<p class="muted">这趟旅行还没有分享给其他成员。</p>'}</div></section>`;}
let locked=false,epoch=0;
function lock(value){
 locked=value;
 for(const el of document.querySelectorAll('#editor,#sections,#trip-selector,#logout,#account-settings,.trip-find-trigger'))el.inert=value;
 saveButton.disabled=value||!dirty||saving;
 if(value)editor.setAttribute('aria-busy','true');else editor.removeAttribute('aria-busy');
}
const requestPreview=(source,local)=>api(local?'/api/ai/template':'/api/ai/organize',{
 method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({source})
});
const canClassify=()=>session?.role==='owner';
const unsaved=()=>dirty||memoryDirty;
function showImportTools(partial){
 const field=editor.querySelector(partial?'#partial-source':'#ai-source');
 if(!partial&&canClassify()){
  const grid=field.closest('.form-grid');
  const section=(name,label,controls)=>{
   const box=document.createElement('details');box.dataset.id=name;box.className='import-tools';
   box.innerHTML='<summary>'+label+'</summary><div class="form-grid"></div>';
   for(const control of controls)box.lastElementChild.append(control);
   grid.after(box);
  };
  section('mimo-settings','MiMo 模型与密钥',[editor.querySelector('#mimo-key').closest('label'),editor.querySelector('#mimo-model').closest('label'),editor.querySelector('.key-action')]);
  section('feishu-source','从飞书链接读取',[editor.querySelector('#ai-link').closest('label'),editor.querySelector('[data-action=read-feishu]').parentElement]);
 }
 field.closest('label').insertAdjacentHTML('beforebegin',importGuide(partial,canClassify()));
 const action=editor.querySelector(partial?'[data-action=partial-organize]':'[data-action=organize]');
 const local=document.createElement('button');local.className='primary';
 local.dataset.action=partial?'partial-template':'template';local.textContent='按模板预览';
 action.before(local);
 action.classList.remove('primary');
 action.textContent=partial?'MiMo 整理这一段':'MiMo 智能分类';
 if(!canClassify()){
  action.remove();
  if(partial)editor.querySelector('.panel .muted').textContent='仅更新指定日期或时段。请按下方时段示例填写。';
  else{
   for(const selector of ['#mimo-key','#mimo-model','#ai-link'])editor.querySelector(selector)?.closest('label').remove();
   for(const selector of ['[data-action=save-ai-key]','[data-action=read-feishu]'])editor.querySelector(selector)?.parentElement.remove();
   editor.querySelector('.panel h2').textContent='按模板导入行程';
   editor.querySelector('.panel .muted').textContent='粘贴模板正文或读取 TXT、Markdown 文件，核对后再保存。';
   editor.querySelector('[data-action=source-file]').textContent='读取 TXT / MD';
   editor.querySelector('.panel .toolbar:last-of-type + .helper')?.remove();
  }
 }
 const preview=partial?partialPreview:aiPreview;
 const target=editor.querySelector(partial?'#partial-preview':'#ai-preview');
 if(preview&&target)target.querySelector('.preview-days')?.insertAdjacentHTML('afterend',previewDetails(preview.trip));
}
const get=path=>path.split('.').reduce((o,k)=>o[k],trip);
const set=(path,value)=>{const keys=path.split('.');const last=keys.pop();get(keys.join('.'))[last]=value;};
function assign(path,value){if(!path.includes('.'))trip[path]=value;else set(path,value);}
const uid=()=> 'id-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const recordOwnerName=record=>participants.find(p=>p.id===record.ownerId)?.displayName||participants.find(p=>p.id===record.ownerId)?.username||'同行者';
const onlyLink=value=>{try{const u=new URL(value.trim());return /^https?:$/.test(u.protocol)&&!(/\s/.test(value.trim()));}catch{return false;}};
const sourceStatus=()=>onlyLink(aiSource)?'当前只有网址，请先读取并核对正文。':`正文 ${aiSource.trim().length} 字。`;
function missingDate(){if(!trip.startDate||!trip.endDate)return trip.days.find(day=>!day.stops.length)?.date||trip.days[0]?.date||trip.startDate||'';const days=new Map(trip.days.map(day=>[day.date,day]));for(let time=Date.parse(trip.startDate+'T12:00:00Z'),end=Date.parse(trip.endDate+'T12:00:00Z');time<=end;time+=86400000){const date=new Date(time).toISOString().slice(0,10);if(!days.get(date)?.stops.length)return date;}return trip.days[0]?.date||trip.startDate;}
const partialScope=()=>({userId:session.userId||'legacy-owner',date:partialDate,start:partialStart,end:partialEnd,mode:partialMode});
function notify(text,error=false){message.textContent=text;message.className=error?'error':'';}
function backupSummary(){if(!backupState?.configured)return '<p class="muted">尚未配置数据库。保存连接后会自动建立第一份完整备份。</p>';const last=backupState.lastSuccess,s=backupState.settings;return `<p class="muted">当前实际备份目标：<strong>${esc(s.host)}:${esc(s.port)} / ${esc(s.database)}</strong></p><p class="muted">${backupState.running?'正在备份…':last?`上次成功：${esc(new Date(last.at).toLocaleString('zh-CN'))} · ${last.files} 个文件 · ${(last.bytes/1048576).toFixed(1)} MB · 快照 #${last.id}`:'该目标尚无成功备份'}</p>${backupState.lastError?`<p class="error">${esc(backupState.lastError)}</p>`:''}<p class="helper">上方输入框的修改只有点击“保存连接并备份”后才会生效。自动检查文件变化，每分钟同步一次；数据库中保留按文件校验的完整快照。</p>`;}
function backupForm(){const s=backupState?.settings||{};return `<section class="panel"><h2>MySQL / MariaDB 数据库备份</h2><p class="muted">备份行程、AI 对话、语音、图片、附件、回忆脚本和其他数据卷文件。数据库连接密码只保存在服务器，不会回显。</p><div class="form-grid"><label>数据库主机<input id="backup-host" autocomplete="off" value="${esc(s.host||'backup-db')}" placeholder="backup-db"></label><label>端口<input id="backup-port" type="number" min="1" max="65535" value="${esc(s.port||3306)}"></label><label>数据库名<input id="backup-database" autocomplete="off" value="${esc(s.database||'trip_backup')}"></label><label>用户名<input id="backup-username" autocomplete="off" value="${esc(s.username||'trip_backup')}"></label><label class="full">密码<input id="backup-password" type="password" autocomplete="new-password" placeholder="${s.hasPassword?'已保存；切换主机或账号时必须重新输入':'填写数据库密码'}"></label><label class="full"><input id="backup-ssl" type="checkbox" ${s.ssl?'checked':''}> 外部数据库使用 TLS（校验证书）</label><label class="full">自定义 CA 证书（可选）<textarea id="backup-ca" rows="3" placeholder="需要私有 CA 时粘贴 PEM；公共 CA 可留空"></textarea></label></div><div class="toolbar"><button data-action="backup-test">测试连接与建表权限</button><button data-action="backup-save" class="primary">保存连接并备份</button><button data-action="backup-now" ${backupState?.configured?'':'disabled'}>立即备份</button><button data-action="backup-refresh">刷新状态</button></div><div id="backup-status">${backupSummary()}</div></section><section class="panel"><h2>其他迁移方式</h2><p class="muted">当前行程 JSON 可手动导出或导入；此文件不包含对话和附件。MySQL 备份保存的是完整数据卷快照。</p><div class="toolbar"><button data-action="export">下载当前行程 JSON ↓</button><button data-action="import">导入行程 JSON ↑</button></div></section>`;}
function backupInput(){return {host:editor.querySelector('#backup-host').value.trim(),port:Number(editor.querySelector('#backup-port').value),database:editor.querySelector('#backup-database').value.trim(),username:editor.querySelector('#backup-username').value.trim(),password:editor.querySelector('#backup-password').value,ssl:editor.querySelector('#backup-ssl').checked,ca:editor.querySelector('#backup-ca').value.trim()};}
function markDirty(){document.querySelector('#save-feedback').textContent='';partialPlan=null;partialPreview=null;dirty=true;version++;document.querySelector('#save-state').textContent='有未保存的修改';saveButton.disabled=saving;}
function field(path,label,type='text',options){const value=get(path);const full=type==='textarea'?'full':'';let control;
 if(type==='select')control=`<select data-path="${path}">${options.map(v=>`<option value="${v}" ${v===value?'selected':''}>${esc(labels[v]||v)}</option>`).join('')}</select>`;
 else if(type==='textarea')control=`<textarea data-path="${path}" rows="3">${esc(value)}</textarea>`;
 else if(type==='checkbox')return `<label class="check-label full"><input type="checkbox" data-path="${path}" ${value?'checked':''}>${label}</label>`;
 else control=`<input type="${type}" data-path="${path}" value="${esc(value)}" ${type==='text'?'maxlength="4000"':''}>`;
 return `<label class="${full}">${label}${control}</label>`;}
function tools(path,index,length){return `<div class="toolbar">${path==='bookings'?'':`<button class="small" data-action="up" data-path="${path}" data-index="${index}" ${index===0?'disabled':''}>↑ 上移</button><button class="small" data-action="down" data-path="${path}" data-index="${index}" ${index===length-1?'disabled':''}>↓ 下移</button>`}<button class="small" data-action="copy" data-path="${path}" data-index="${index}">复制</button><button class="small danger" data-action="remove" data-path="${path}" data-index="${index}">删除</button></div>`;}
function attachment(path){const a=get(path).attachment;return `<div class="attachment">${a?`<button type="button" class="small" data-preview="${esc(a.id)}" data-name="${esc(a.name)}">预览：${esc(a.name)}</button><button class="small" data-action="detach" data-path="${path}">移除关联</button>`:'<span class="muted">暂无附件，前台将显示文字信息。</span>'}<button class="small" data-action="upload" data-path="${path}">上传 PDF / 图片</button><span class="helper">最大 12 MB；上传后请保存。</span></div>`;}
function shopEditor(path,stop){return stop.layout==='area'||stop.shops?.length?`<p class="helper">按前台展示顺序编辑；每家店可分别填写地图搜索地点。</p>${(stop.shops||[]).map((shop,i)=>`<div class="shop-editor">${field(path+'.shops.'+i+'.name','店铺名称')}${field(path+'.shops.'+i+'.tag','标记（补货 / 可选）')}${field(path+'.shops.'+i+'.detail','店铺说明','textarea')}${field(path+'.shops.'+i+'.location','店铺地图搜索地点')}<div class="shop-editor-actions"><button type="button" class="small" data-action="up-shop" data-path="${path}" data-index="${i}" ${i===0?'disabled':''}>↑ 上移</button><button type="button" class="small" data-action="down-shop" data-path="${path}" data-index="${i}" ${i===(stop.shops||[]).length-1?'disabled':''}>↓ 下移</button><button type="button" class="small danger" data-action="remove-shop" data-path="${path}" data-index="${i}">删除店铺</button></div></div>`).join('')}<button type="button" class="small" data-action="add-shop" data-path="${path}">＋ 增加店铺</button>`:'';}
const managedStopLinks=(stop,key)=>stop.linkEdits?.[key]??stopResourceRows(stop,key);

function stopLinkEditor(path,stop,key,rows){
 const map=key==='map';
 return `<div class="stop-link-list">${rows.map((row,index)=>{
  const attr=`data-stop-link-path="${path}" data-resource-key="${key}" data-link-row="${index}"`;
  return `<section class="stop-link-editor"><strong>链接 ${index+1}</strong><div class="form-grid">
   <label>前台显示名称<input ${attr} data-link-field="title" maxlength="180" value="${esc(row.title)}" placeholder="留空时自动识别"></label>
   <label>网址<input ${attr} data-link-field="url" type="url" maxlength="2048" value="${esc(row.url)}" placeholder="${map?'粘贴 Google 地图分享链接':'粘贴网页地址'}"></label>
   </div><button type="button" class="small danger" data-action="remove-stop-link" data-resource="${key}" data-path="${path}" data-index="${index}">移除此链接</button></section>`;
 }).join('')||'<p class="helper">还没有单独添加的链接。</p>'}
 <button type="button" class="small" data-action="add-stop-link" data-resource="${key}" data-path="${path}">＋ 添加链接</button>
 ${map&&!rows.length&&stop.location?`<label class="check-label"><input type="checkbox" data-auto-navigation="${path}" ${stop.noAutoNavigation?'':'checked'}> 允许用导航点自动生成地图链接</label>`:''}
 </div>`;
}

function tripWithLinkChanges(input){
 if(!input.days.some(day=>day.stops.some(stop=>stop.linkEdits)))return input;
 const updated=structuredClone(input);
 for(const day of updated.days)for(const stop of day.stops){
  if(!stop.linkEdits)continue;
  for(const [key,rows] of Object.entries(stop.linkEdits)){
   try{writeStopResourceRows(stop,key,rows,uid);}
   catch(error){
    const path='days.'+updated.days.indexOf(day)+'.stops.'+day.stops.indexOf(stop);
    error.message='「'+stop.title+'」 '+error.message;
    error.fieldPath=path;
    error.selector='[data-stop-link-path="'+path+'"][data-resource-key="'+key+'"][data-link-row="'+error.rowIndex+'"][data-link-field="'+error.field+'"]';
    throw error;
   }
  }
  delete stop.linkEdits;
 }
 return updated;
}
function stopResources(path,stop){
 const photos=stop.photos||[];
 const photoFields=`<p class="helper">首张图片用作站点缩略图。PNG / JPG 图片对同行者可见，私人订单请放在预订或票券中。</p>
 <div class="photo-editor-grid">${photos.map((p,i)=>`<div class="photo-editor"><img src="/api/photos/${esc(p.id)}" alt="${esc(p.caption||p.name)}">
 <details data-id="${esc(stop.id)}-caption-${i}"><summary>编辑图片说明</summary><label>图片说明<input data-path="${path}.photos.${i}.caption" value="${esc(p.caption||'')}"></label></details>
 <button type="button" class="small danger" data-action="remove-photo" data-path="${path}" data-index="${i}">移除这张图片</button></div>`).join('')}</div>
 <button type="button" class="small" data-action="upload-photo" data-path="${path}">＋ 上传图片</button>`;
 const references=managedStopLinks(stop,'reference'),maps=managedStopLinks(stop,'map');
 const modules=[
  ['map','地图导航',maps.length?maps.length+' 条链接':automaticStopMap(stop)?'由导航点生成':stop.location?'已有导航点':'添加导航点',
   field(path+'.location','导航点（地图定位，可填地点名或经纬度）')+stopLinkEditor(path,stop,'map',maps)],
  ['reference','参考链接',references.length?references.length+' 条链接':'添加网址',stopLinkEditor(path,stop,'reference',references)],
  ['photos','图片参考',photos.length?photos.length+' 张':'上传图片',photoFields]
 ];
 return modules.map(([key,title,summary,fields])=>{
  const visible=showsResource(stop,key);
  const button=`<button type="button" class="small ${visible?'danger':''}" aria-label="${visible?'移除':'恢复'}${title}"
   data-action="toggle-stop-resource" data-resource="${key}" data-path="${path}">${visible?'移除前台入口':'恢复前台显示'}</button>`;
  return editGroup(stop.id+'-resource-'+key,title,visible?summary:'前台已移除 · '+summary,
   (visible||key!=='photos'?fields:'')+button);
 }).join('');
}

function editGroup(id,title,summary,body){
 return `<details class="edit-group full" data-id="${esc(id)}">
  <summary><strong>${title}</strong><small>${esc(summary)}</small></summary>
  <div class="edit-fields">${body}</div>
 </details>`;
}

function noteField(path,title,hint,example,limit=10000){
 return `<label class="note-field">
  <span><strong>${title}</strong><small>${hint}</small></span>
  <textarea rows="2" data-path="${path}" maxlength="${limit}" placeholder="${esc(example)}">${esc(get(path))}</textarea>
 </label>`;
}

function stopDetails(path,stop){
 const extensions=(stop.extensions||[]).map((entry,i)=>{
  if(isResourceBucket(entry.title))return '';
  return `<div class="extension-editor">
   ${field(path+'.extensions.'+i+'.title','折叠标题')}
   ${field(path+'.extensions.'+i+'.body','扩展内容','textarea')}
   <button type="button" class="small danger" data-action="remove-extension" data-path="${path}" data-index="${i}">删除</button>
  </div>`;
 }).filter(Boolean);
 const preparations=stop.preparations||[];
 const extra=`${noteField(path+'.alternative','其他提示','卡片下方，点击展开','例：排队太久时，可以改去附近的咖啡馆。',4000)}
  ${extensions.join('')}
  <div class="toolbar">
   <button type="button" class="small" data-action="add-extension" data-path="${path}">＋ 折叠说明</button>
   <button type="button" class="small" data-action="add-parallel" data-path="${path}">＋ 同时段同行分组</button>
  </div>`;
 const checklist=preparations.map((entry,i)=>`<div class="prep-editor">
  ${field(path+'.preparations.'+i+'.title','准备内容')}
  ${field(path+'.preparations.'+i+'.done','已准备','checkbox')}
  <button type="button" class="small danger" data-action="remove-prep" data-path="${path}" data-index="${i}">删除</button>
 </div>`).join('')+`<button type="button" class="small" data-action="add-prep" data-path="${path}">＋ 增加准备项</button>`;
 const settings=`<div class="form-grid">
  ${field(path+'.kind','类型（影响配图与交通识别）','select',['walk','transport','flight','hotel','food','shopping','event','museum'])}
  ${field(path+'.layout','展示方式（区域游逛用店铺列表代替摘要）','select',['standard','area'])}
  ${field(path+'.status','安排性质（已确认或备选标签）','select',['planned','confirmed','optional','done'])}
  ${field(path+'.progress','实际进度（时间旁的状态）','select',['upcoming','completed','incomplete'])}
  ${field(path+'.cost','参考价（显示在提醒框内）')}
  ${field(path+'.source','来源 / 页码（卡片底部）')}
 </div>`;
 return `<div class="stop-notes">
  ${stop.timing?field(path+'.timing.label','前台参考时段（按实际进度联动）'):''}
  ${noteField(path+'.transport','路线','到这一站怎么走 · 显示在卡片上方','例：从酒店步行约 8 分钟，走东门。',4000)}
  ${stop.layout==='area'?'':noteField(path+'.description','摘要','这一站做什么 · 显示在标题下方','例：坐缆车上山，在观景台拍照。')}
  ${stop.layout==='area'||stop.shops?.length?editGroup(stop.id+'-shops','逛店顺序',(stop.shops||[]).length+' 家店',shopEditor(path,stop)):''}
  ${noteField(path+'.tips','提醒','需要留意什么 · 显示在提示框内','例：末班下山缆车 16:00，提前 15 分钟排队。')}
 </div>
 ${stopResources(path,stop)}
 ${editGroup(stop.id+'-preps','准备事项',preparations.length?preparations.length+' 项':'添加清单',checklist)}
 ${editGroup(stop.id+'-extra','补充说明与分组',[stop.alternative?'有提示':'',extensions.length?extensions.length+' 项':''].filter(Boolean).join(' · ')||'可选',extra)}
 ${editGroup(stop.id+'-settings','站点设置',[labels[stop.kind],labels[stop.status],labels[stop.progress],stop.cost].filter(Boolean).join(' · '),settings)}`;
}

function stopRow(day,dayPath,stop,index,optionTitle){
 const list=dayPath+'.stops',path=list+'.'+index;
 const label='第 '+(index+1)+' 站';
 return `<article class="schedule-row">
  <div class="schedule-main">
   <span class="stop-number">${String(index+1).padStart(2,'0')}</span>
   <div class="schedule-time">
    <input type="time" aria-label="${label}开始时间" data-path="${path}.time" value="${esc(stop.time)}">
    <span>–</span>
    <input type="time" aria-label="${label}结束时间" data-path="${path}.endTime" value="${esc(stop.endTime)}">
   </div>
   <div class="schedule-title">
    ${optionTitle?`<span class="option-name" data-option-label>${esc(optionTitle)}</span>`:''}
    <textarea rows="1" enterkeyhint="next" data-stop-title data-path="${path}.title" aria-label="${label}地点或安排" maxlength="180" placeholder="填写地点或安排">${esc(stop.title)}</textarea>
    ${stop.timing?`<small data-timing-label>弹性时段 · ${esc(stop.timing.label)}</small>`:''}
   </div>
  </div>
  <details class="schedule-details" data-id="${esc(stop.id)}">
   <summary aria-label="${label}详情"><span>详情</span><span>收起</span></summary>
   <div class="row-content">
    <div class="preview-line">
     <button type="button" class="small" data-preview-stop="${path}">前台预览</button>
     <small>点选预览内容可定位到输入框</small><span role="alert"></span>
    </div>
    ${stopDetails(path,stop)}
    <div class="row-actions">${tools(list,index,day.stops.length)}
     <button type="button" class="small" data-collapse-edit>收起 ↑</button>
    </div>
   </div>
  </details>
 </article>`;
}

function dailyEditor(day,index){
 const path='days.'+index;
 const groups=day.routeGroups||[];
 const options=new Map();
 for(const group of groups)for(const option of group.options){
  for(const id of option.stopIds)options.set(id,option.title);
 }
 const dayFields=`<div class="form-grid">
  ${field(path+'.date','日期','date')}
  ${field(path+'.city','城市 / 路线')}
  ${field(path+'.theme','当日主题')}
  ${field(path+'.cityEn','城市英文名')}
  ${field(path+'.intro','当天说明','textarea')}
  ${field(path+'.demo','标记为演示日（不作为正式安排）','checkbox')}
 </div>${tools('days',index,trip.days.length)}`;
 const add=`<button type="button" class="primary" data-action="add" data-path="${path}.stops">＋ 添加行程</button>`;
 return `<div class="daily-settings">
  ${editGroup(day.id+'-day','当天概览',day.city,dayFields)}
  ${editGroup(day.id+'-routes','分支与可选路线',groups.length?groups.length+' 组':'设置 Plan A / B',branchEditor(day,index,field))}
 </div>
 <div class="section-actions schedule-actions"><div><h2>时间表 <small>${day.stops.length} 站</small></h2>
 <p class="helper">直接改时间和地点，回车填写下一站。</p></div>${add}</div>
 <div class="schedule-table">
  ${day.stops.map((stop,i)=>stopRow(day,path,stop,i,options.get(stop.id))).join('')||'<p class="empty">点击「添加行程」写下第一站。</p>'}
 </div>
 ${day.stops.length>4?`<div class="schedule-bottom">${add}</div>`:''}`;
}

function recordPrivacy(path,record){const scope=record.visibility||'private',others=participants.filter(u=>u.id!==session.userId);return `<section class="record-privacy full"><h3>资料可见范围</h3><p class="helper">每日行程仍然共享；这份预订、确认号、备注和附件按下方范围展示。新资料默认仅自己可见。</p><label>谁可以查看<select data-path="${path}.visibility">${Object.entries(visibilityLabels).map(([value,label])=>`<option value="${value}" ${value===scope?'selected':''}>${label}</option>`).join('')}</select></label><div class="record-audience" ${scope==='selected'?'':'hidden'}>${others.map(user=>`<label class="check-label"><input type="checkbox" data-record-audience="${path}" value="${esc(user.id)}" ${record.visibleTo?.includes(user.id)?'checked':''}>${esc(accountLabel(user))}</label>`).join('')||'<p class="helper">请先让同行者注册并获得这趟旅行的分享权限，再指定查看成员。</p>'}</div><p class="helper">获得查看授权的同行者不能改动或转授权你的资料。全体同行者也包括以后加入这趟旅行的成员。修改后请保存。</p></section>`;}
function item(path,index,content,meta='',position=index){const v=get(path)[index],isRecord=['bookings','tickets'].includes(path);if(isRecord&&!ownsRecord(v,session.userId))return `<details class="item shared-record" data-id="${v.id}"><summary><span class="index">${String(position+1).padStart(2,'0')}</span><div><strong>${esc(v.title)}</strong><span class="meta">${esc(meta)} · ${esc(recordOwnerName(v))}分享 · 只读</span></div></summary><div class="item-body"><p class="helper">由${esc(recordOwnerName(v))}上传，${recordVisibilityLabel(v)}。只有上传者可以修改或删除。</p><fieldset disabled class="readonly-record-fields"><div class="form-grid">${content}</div></fieldset>${v.attachment?`<button type="button" data-preview="${esc(v.attachment.id)}" data-name="${esc(v.attachment.name)}">预览附件</button>`:''}<div class="item-close-row"><button type="button" class="small" data-collapse-edit>收起 ↑</button></div></div></details>`;if(isRecord)content+=recordPrivacy(path+'.'+index,v);const transfer=['bookings','tickets'].includes(path)?`<button class="small" data-action="move-record" data-path="${path}" data-index="${index}">移至${path==='bookings'?'票券':'预订'}</button>`:'';return `<details class="item" data-id="${v.id}"><summary><span class="index">${String(position+1).padStart(2,'0')}</span><div><strong>${esc(v.title)}</strong><span class="meta">${esc(meta)}</span></div></summary><div class="item-body"><div class="form-grid">${content}</div>${['bookings','tickets'].includes(path)?attachment(path+'.'+index):''}${tools(path,index,get(path).length)}${transfer}<div class="item-close-row"><button type="button" class="small" data-collapse-edit>收起 ↑</button></div></div></details>`;}
function renderPartial(){
 const changes=partialPlan?.changes,oldDay=trip.days.find(day=>day.date===partialDate),afterDay=partialPlan?.trip.days.find(day=>day.date===partialDate),removed=changes?.removed?oldDay?.stops.filter(stop=>!afterDay?.stops.some(item=>item.id===stop.id))||[]:[];
 editor.innerHTML=`<section class="panel"><h2>只更新一天或一个时段</h2><p class="muted">适合补齐缺少的日期，或调整某一天的部分安排。只发送下方粘贴的内容给 MiMo，不会重新读取整份文档。</p><div class="form-grid"><label>目标日期<input id="partial-date" type="date" value="${esc(partialDate)}"></label><label>写入方式<select id="partial-mode"><option value="add" ${partialMode==='add'?'selected':''}>只新增缺少的安排</option><option value="update" ${partialMode==='update'?'selected':''}>更新同时间节点并新增</option><option value="replace" ${partialMode==='replace'?'selected':''}>替换选定时段的安排</option></select></label><label>开始时间（可选）<input id="partial-start" type="time" value="${esc(partialStart)}"></label><label>结束时间（可选）<input id="partial-end" type="time" value="${esc(partialEnd)}"></label><label class="full">这一段的行程原文<textarea id="partial-source" rows="16" maxlength="79000" placeholder="例如：10月16日｜大阪&#10;09:00–10:00｜梅田…&#10;摘要：…&#10;提醒：…">${esc(partialSource)}</textarea></label></div><p class="helper">时间留空表示整天；填写时间后只处理该范围内的节点。首次补 10 月 16 日可选“只新增”。其他日期与未选时段不受影响；更新同时间节点会保留图片和已勾选准备项。替换模式会移除未匹配的旧节点。</p><button class="primary" data-action="partial-organize">整理并预览这一段</button></section>${partialPreview&&partialPlan?`<section class="panel partial-preview" id="partial-preview"><h2>写入预览 · ${esc(partialDate)}${partialStart?` ${esc(partialStart)}–${esc(partialEnd)}`:' 全天'}</h2><p class="partial-counts"><span>新增 <strong>${changes.added}</strong></span><span>更新 <strong>${changes.updated}</strong></span><span>移除 <strong>${changes.removed}</strong></span><span>预订 +${changes.bookings.added} / 更新 ${changes.bookings.updated}</span><span>票券 +${changes.tickets.added} / 更新 ${changes.tickets.updated}</span></p><div class="preview-days">${partialPreview.trip.days.flatMap(day=>day.stops).map(stop=>`<p><strong>${esc(stop.time||'待定')} ${esc(stop.title)}</strong>${stop.description?`<br>${esc(stop.description)}`:''}</p>`).join('')||'<p>没有新的时间线节点。</p>'}</div>${removed.length?`<details class="partial-removed"><summary>将移除的 ${removed.length} 项现有安排</summary><ul>${removed.map(stop=>`<li>${esc(stop.time)} ${esc(stop.title)}</li>`).join('')}</ul></details>`:''}${partialPreview.warnings.length?`<details><summary>待核对 · ${partialPreview.warnings.length}</summary><ul>${partialPreview.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}${partialPreview.trip.checklist.length?`<p class="helper">本入口仅写入该日期的行程、预订和票券；预览中的 ${partialPreview.trip.checklist.length} 项全局清单不会写入。</p>`:''}<p class="helper">预订和票券只新增或更新同名记录，不删除原有凭证和附件。</p><button class="primary" data-action="partial-apply">确认写入并保存</button></section>`:''}`;
}
function renderPreparations(){
 const rows=preparationRows(trip),pending=pendingPreparationCount(trip);
 const groups=trip.days.flatMap((day,dayIndex)=>[...(day.routeGroups||[]).flatMap((group,groupIndex)=>group.preparations?.length?[{day,dayIndex,stop:group,path:`days.${dayIndex}.routeGroups.${groupIndex}`,decision:true}]:[]),...day.stops.flatMap((stop,stopIndex)=>stop.preparations?.length?[{day,dayIndex,stop,path:`days.${dayIndex}.stops.${stopIndex}`}]:[])]);
 editor.innerHTML=`<section class="panel"><h2>行程中的待办事项</h2><p class="muted">全部方案共 ${rows.length} 项，选择前确认及当前路线待完成 <span data-pending-preps>${pending}</span> 项。这里与前台顶部使用同一套准备事项；勾选或修改后请点击右上角“保存修改”。</p></section>${groups.map(({day,stop,path,decision})=>{const preps=stop.preparations;return `<section class="panel prep-group"><h2>${esc(day.date)} · ${esc(stop.time||'时间待定')} · ${esc(stop.title)}${decision?' · 选择前确认':''}</h2><div class="prep-manage-list">${preps.map((item,index)=>`<div class="prep-manage-row">${field(`${path}.preparations.${index}.title`,'准备事项')}${field(`${path}.preparations.${index}.done`,'已完成','checkbox')}<button type="button" class="small danger" data-action="remove-prep" data-path="${path}" data-index="${index}">删除</button></div>`).join('')}</div><button type="button" class="small" data-action="add-prep" data-path="${path}">＋ 添加此节点的待办</button></section>`;}).join('')||'<div class="empty">这趟旅行尚无时间节点准备事项。可到“每日行程”中的对应节点添加。</div>'}`;
}
function appearanceForm(){const s=normalizeTheme(trip.appearance),active=resolveTheme(trip),logo=themePalette(active).primary;return `<section class="panel appearance-panel"><h2>旅行配色</h2><p class="muted">配色跟随这趟旅行保存，同行者看到相同主题。自动配色根据目的地选择，大阪为城市绿，北海道为冰雪蓝。</p><div class="form-grid"><label>配色方式<select id="theme-mode"><option value="auto" ${s.mode==='auto'?'selected':''}>按目的地自动选择</option><option value="preset" ${s.mode==='preset'?'selected':''}>选择预设配色</option><option value="custom" ${s.mode==='custom'?'selected':''}>自定义主题色</option></select></label><label id="theme-preset-field" ${s.mode==='preset'?'':'hidden'}>预设配色<select id="theme-preset">${themePresets.map(p=>`<option value="${p.id}" ${s.preset===p.id?'selected':''}>${p.name}</option>`).join('')}</select></label><label id="theme-custom-field" ${s.mode==='custom'?'':'hidden'}>自定义颜色<div class="theme-color-inputs"><input id="theme-color" type="color" value="${s.color}" aria-label="选择主题颜色"><input id="theme-hex" value="${s.color}" maxlength="7" pattern="#[a-fA-F0-9]{6}" aria-label="主题 HEX 色值"></div></label></div><div class="theme-preview"><img data-brand-kind="icon" src="/brand/icon.svg?color=${logo.slice(1)}&amp;v=3" width="724" height="606" alt="主题贝壳标志"><div><strong id="theme-preview-name">${active.name}</strong><p>路线、提醒、按钮和贝壳标志一起呼应目的地。</p></div></div><p class="helper">选色后可实时预览；点击右上角「保存修改」后，前台刷新生效。过浅的颜色会自动调整文字和按钮深度，保证易读。</p></section>`;}
function render(){
 document.querySelector('.trip-find-trigger').hidden=!trip;
 const stripLeft=editor.querySelector(".day-strip")?.scrollLeft||0;
 applyTripTheme(trip||{});const opened=new Set([...editor.querySelectorAll('details[data-id][open]')].map(e=>e.dataset.id));if(!trip){document.querySelector('#trip-selector').innerHTML='';document.querySelector('#sections').innerHTML='<button data-section="trips" class="active">我的旅行</button>';document.querySelector('#page-title').textContent='我的旅行';editor.innerHTML='<section class="panel"><h2>建立自己的旅行</h2><p class="muted">你还没有可编辑的旅行。可以新建一趟，再从前台分享给已经注册的同伴。</p><button data-action="new-trip" class="primary">＋ 新建旅行</button></section>';return;}
 document.querySelector('#trip-selector').innerHTML=tripList.map(t=>`<option value="${esc(t.id)}" ${t.id===tripId?'selected':''}>${esc(t.title)}</option>`).join('');
 document.querySelector('#sections').innerHTML=visibleSections().map(([id,label])=>`<button data-section="${id}" class="${id===section?'active':''}">${id==='ai'&&!canClassify()?'模板导入':label}${id==='checklist'?`<small>${pendingPreparationCount(trip)}</small>`:Array.isArray(trip[id])?`<small>${trip[id].length}</small>`:''}</button>`).join('');
 document.querySelector('#page-title').textContent=visibleSections().find(s=>s[0]===section)?.[1]||'行程工作台';
 if(section==='trips')editor.innerHTML=`<div class="section-actions"><p class="muted">你可以管理自己的旅行，也可以编辑别人授权给你的旅行。</p><button data-action="new-trip" class="primary">＋ 新建旅行</button></div><div class="trip-grid">${tripList.map(t=>`<section class="panel trip-card ${t.id===tripId?'current':''}"><h2>${esc(t.title)}</h2><p class="muted">${esc([t.startDate,t.endDate].filter(Boolean).join(' — ')||'日期待定')} · ${t.days} 天 · ${t.permission==='owner'?'我创建的':'受邀编辑'}</p><div class="toolbar"><button data-action="switch-trip" data-id="${esc(t.id)}" ${t.id===tripId?'disabled':''}>${t.id===tripId?'当前旅行':'切换并编辑'}</button>${t.permission==='owner'?`<button class="small danger" data-action="delete-trip" data-id="${esc(t.id)}">删除</button>`:''}</div></section>`).join('')}</div>`;
 if(section==='overview')editor.innerHTML=`<div class="summary-grid"><div><strong>${trip.days.length}</strong><span>旅行天数</span></div><div><strong>${trip.days.reduce((n,d)=>n+activeStops(d).length,0)}</strong><span>当前路线站点</span></div><div><strong>${trip.bookings.filter(b=>!b.used).length}</strong><span>未使用预订</span></div><div><strong>${trip.tickets.length}</strong><span>机票、车票与凭证</span></div></div><section class="panel"><div class="panel-head"><h2>这次旅行</h2><span class="muted">前台封面与旅行信息</span></div><div class="form-grid">${field('title','旅行名称')}${field('subtitle','副标题')}${field('cityFrom','封面起点文字')}${field('cityTo','封面目的地')}${field('startDate','开始日期','date')}${field('endDate','结束日期','date')}${field('travelers','同行人数 / 说明')}${field('notice','行程提醒','textarea')}</div></section>${editGroup('overview-theme','旅行配色',resolveTheme(trip).name,appearanceForm())}<p class="helper">修改后点击右上角「保存修改」，前台刷新即可看到最新内容。所有日期与时间由你管理，跨时区说明可写在行程备注中。</p>`;
 if(section==='overview'){
  editor.querySelector('.summary-grid').insertAdjacentHTML('afterend',inspectionPanel(trip));
  if(tripPermission==='owner')editor.insertAdjacentHTML('beforeend',`<section class="panel"><h2>公开攻略</h2><p class="helper">从已保存的行程中整理景点与餐饮。发布前可以逐站核对，和同行分享互相独立。</p><a target="_blank" rel="noopener" href="/discover?publish=${encodeURIComponent(tripId)}">整理或管理公开版 ↗</a></section>`);
 }
 if(section==='sharing')editor.innerHTML=sharingForm();
 if(section==='users')editor.innerHTML=`<section class="panel"><h2>成员账号</h2><p class="muted">新用户注册后需要你的批准。批准仅激活账号；成员仍须获得某趟旅行的分享权限，才可以查看或修改那趟行程。</p><div class="account-list">${users.map(user=>`<div class="account-row"><div><strong>${esc(user.username)}</strong><small>${user.role==='owner'?'管理员':user.status==='pending'?'等待批准':'已批准'} · 注册于 ${esc(new Date(user.createdAt).toLocaleString('zh-CN'))}</small></div><div class="toolbar">${user.status==='pending'?`<button class="primary small" data-action="approve-user" data-id="${esc(user.id)}">批准</button>`:''}${user.role!=='owner'?`<button class="small danger" data-action="remove-user" data-id="${esc(user.id)}">移除</button>`:''}</div></div>`).join('')||'<p class="muted">暂无成员。</p>'}</div></section>`;
 if(section==='memories')editor.innerHTML=memory?`<section class="panel memory-intro"><h2>旅行回忆 · 攻略脚本</h2><p class="muted">以真实行程为骨架，以你在 AI 对话中的原话和调整为素材。这里的草稿独立保存，不会改动前台行程。</p><p>已关联 ${memory.sources.messageCount} 条对话记录；展示最近 ${memory.sources.notes.length} 条你的原话与 ${memory.sources.changes.length} 条行程调整。</p><div class="toolbar"><button data-action="memory-refresh">根据最新行程重新生成初稿</button><button class="primary" data-action="memory-save">保存脚本</button><button data-action="memory-export">导出 Markdown</button></div><small class="helper">${memoryDirty?'有未保存的脚本修改':memory.updatedAt?'上次保存：'+esc(new Date(memory.updatedAt).toLocaleString('zh-CN')):'尚未保存脚本'}</small></section><section class="panel memory-editor"><label>视频标题<input data-memory="title" maxlength="180" value="${esc(memory.draft.title)}"></label><label>开场旁白<textarea data-memory="opening" maxlength="10000" rows="4">${esc(memory.draft.opening)}</textarea></label>${memory.draft.days.map((day,i)=>{const source=memory.sources.days.find(s=>s.date===day.date),notes=memory.sources.notes.filter(n=>n.date===day.date),changes=memory.sources.changes.filter(c=>c.date===day.date);return `<div class="memory-day"><h3>${esc(day.date)} · ${esc(source?.city||day.title)}</h3><details><summary>查看这一天的行程与真实记录</summary><ol>${(source?.stops||[]).map(stop=>`<li>${esc(stop.time||'待定')} ${esc(stop.title)} · ${esc(labels[stop.progress]||'未到达')}${stop.transport?`<br><small>路线：${esc(stop.transport)}</small>`:''}${stop.tips?`<br><small>提醒：${esc(stop.tips)}</small>`:''}</li>`).join('')}</ol>${notes.length?`<strong>你的原话</strong><ul>${notes.map(note=>`<li>${esc(note.text)}</li>`).join('')}</ul>`:''}${changes.length?`<strong>实际调整</strong><ul>${changes.map(change=>`<li>${esc(change.title)}：${esc(change.fields.join('、'))}</li>`).join('')}</ul>`:''}</details><label>本日章节标题<input data-memory="days.${i}.title" maxlength="180" value="${esc(day.title)}"></label><label>本日脚本<textarea data-memory="days.${i}.script" maxlength="20000" rows="9">${esc(day.script)}</textarea></label></div>`;}).join('')}<label>收尾感想<textarea data-memory="closing" maxlength="10000" rows="4">${esc(memory.draft.closing)}</textarea></label></section><section class="panel"><h2>未归入旅行日期的随记</h2><p class="muted">出发前或日期无法对应的对话保留在这里，便于写开场、总结和删减理由。</p><ul class="memory-notes">${memory.sources.notes.filter(note=>!memory.sources.days.some(day=>day.date===note.date)).map(note=>`<li><small>${esc(new Date(note.at).toLocaleString('zh-CN'))}</small>${esc(note.text)}</li>`).join('')||'<li>暂无</li>'}</ul></section>`:'<section class="panel"><p>正在整理旅行素材…</p></section>';
 if(section==='days'){
  dayIndex=Math.max(0,Math.min(dayIndex,trip.days.length-1));const d=trip.days[dayIndex],p='days.'+dayIndex;
  editor.innerHTML=`<div class="day-strip">${trip.days.map((d,i)=>`<button data-day="${i}" class="${i===dayIndex?'active':''}"><strong>${esc(d.date.slice(5).replace('-','/'))||'待定'}</strong><span>${esc(d.city)}</span></button>`).join('')}<button data-action="add" data-path="days">＋ 添加一天</button></div>`+(d?dailyEditor(d,dayIndex):'<div class="empty">添加第一天，开始整理你的旅行。</div>');
 }
 if(section==='bookings'||section==='tickets'){
  const isBooking=section==='bookings';
  const records=trip[section].map((record,index)=>({record,index}));
  if(isBooking)records.sort((a,b)=>compareBookingTime(a.record,b.record));
  editor.innerHTML=`<div class="section-actions"><p class="muted">${isBooking?'餐厅、参观与服务预约':'机票、车票、酒店确认单与门票'} · 你可见的 ${trip[section].length} 项</p><button data-action="add" data-path="${section}">＋ 新增${isBooking?'预订':'票券'}</button></div>`+records.map(({record:b,index:i},position)=>{
   const p=section+'.'+i;
   const fields=field(p+'.title','名称')+field(p+'.kind','类型','select',isBooking?['food','visit','service','other']:['flight','transport','hotel','admission'])+field(p+'.date','日期 / 入住日期','date')+field(p+'.endDate','结束 / 退房日期','date')+field(p+'.time','时间','time')+field(p+'.status','状态','select',['pending','confirmed','cancelled'])+(isBooking?field(p+'.used','已核销 / 已使用','checkbox'):'')+field(p+'.reference','确认号 / 预约号')+
    editGroup(b.id+'-info','地址、费用与备注',[b.location,b.cost,b.url?'有链接':'',b.notes?'有备注':''].filter(Boolean).join(' · ')||'可选',
     '<div class="form-grid">'+field(p+'.location','地址 / 地点')+field(p+'.cost','金额与币种')+field(p+'.url','订单 / 官网链接','url')+field(p+'.notes','备注、取消条件与时区说明','textarea')+'</div>');
   return item(section,i,fields,[b.date,b.time,labels[b.kind],b.used?'已使用':labels[b.status],recordVisibilityLabel(b),b.attachment?'有附件':'文字信息'].filter(Boolean).join(' · '),position);
  }).join('');
 }
 if(section==='checklist')renderPreparations();
 if(section==='ai'&&!canClassify())document.querySelector('#page-title').textContent='模板导入';
 if(section==='ai')editor.innerHTML=`<section class="panel"><h2>导入旅行计划</h2><p class="muted">可填写下方飞书链接读取正文，也可粘贴正文或选择 Word / TXT / Markdown 文件。长文档会自动按日期和段落分段整理。固定规则会提取日期与时间线，把餐厅、参观和服务放入预订，机票、车票、酒店和门票放入票券。</p><div class="form-grid"><label>MiMo API Key<input id="mimo-key" type="password" autocomplete="off" placeholder="${aiSettings?.configured?'已保存；留空表示不更改':'在此输入 API Key'}"></label><div class="key-action"><button data-action="save-ai-key">保存密钥</button><span class="helper">密钥仅保存在服务器数据卷，不回显给浏览器。</span></div><label class="full">行程原文<textarea id="ai-source" rows="9" maxlength="80000" placeholder="粘贴飞书文档正文、粗略行程或出发前待办…">${esc(aiSource)}</textarea></label></div><p class="helper" id="ai-source-status">${esc(sourceStatus())}</p><div class="toolbar"><button data-action="source-file">读取 Word / TXT / MD</button><button class="primary" data-action="organize">开始分类</button></div><p class="helper">仅选择 MiMo 智能分类时发送原文给模型。PDF 请先复制文字或导出为文本。</p></section>${aiPreview?`<section class="panel" id="ai-preview"><h2>分类预览：${esc(aiPreview.trip.title)}</h2><p>${aiPreview.trip.days.length} 天 · ${aiPreview.trip.days.reduce((n,d)=>n+d.stops.length,0)} 项行程 · ${aiPreview.trip.days.reduce((n,d)=>n+(d.routeGroups?.length||0),0)} 个分支 · ${aiPreview.trip.bookings.length} 项预订 · ${aiPreview.trip.tickets.length} 张票券 · ${aiPreview.trip.days.reduce((n,d)=>n+d.stops.reduce((m,stop)=>m+(stop.photos?.length||0),0),0)} 张照片</p><div class="preview-days">${aiPreview.trip.days.map(d=>`<p><strong>${esc(d.date||'日期待定')} ${esc(d.city)}</strong><br>${d.stops.map(s=>`${esc(s.time)} ${esc(s.title)}`).join(' · ')}${(d.routeGroups||[]).map(g=>`<br><strong>分支：${esc(g.title)}</strong> · ${g.options.map(o=>esc(o.title)+'（'+o.stopIds.length+'站）').join(' / ')}${g.preparations.length?' · 选择前确认 '+g.preparations.length+' 项':''}`).join('')}</p>`).join('')}</div><h3>待核对</h3><ul>${aiPreview.warnings.map(w=>`<li>${esc(w)}</li>`).join('')||'<li>没有特别标记</li>'}</ul><details><summary>已跳过的内容</summary><ul>${aiPreview.excluded.map(w=>`<li>${esc(w)}</li>`).join('')||'<li>无</li>'}</ul></details><div class="toolbar"><button class="primary" data-action="ai-new-trip">建立新旅行并填入</button><button data-action="ai-merge">合并并保存到当前旅行</button><button data-action="ai-replace">替换当前旅行编辑区</button></div></section>`:''}`;
 if(section==='partial'){renderPartial();showImportTools(true);}
 if(section==='ai'){
  editor.querySelector('.panel > .muted').textContent='粘贴文字或读取 Word、TXT、Markdown 或飞书正文。先预览，再决定新建或合并。';
  const label=document.createElement('label');label.textContent='模型名称';const input=document.createElement('input');input.id='mimo-model';input.type='text';input.maxLength=96;input.value=aiSettings?.model||'mimo-v2.6-pro';input.placeholder='例如 mimo-v2.6-pro';input.setAttribute('list','mimo-model-options');const options=document.createElement('datalist');options.id='mimo-model-options';for(const name of ['mimo-v2.6-pro','mimo-v2.6-flash','mimo-v2.6-pro-ultraspeed','mimo-v2.5-pro','mimo-v2.5']){const option=document.createElement('option');option.value=name;options.append(option);}label.append(input,options);editor.querySelector('#mimo-key').closest('label').after(label);editor.querySelector('[data-action="save-ai-key"]').textContent='保存密钥和模型';
  const link=document.createElement('label');link.className='full';link.textContent='飞书知识库链接';const linkInput=document.createElement('input');linkInput.id='ai-link';linkInput.type='url';linkInput.value=aiLink;linkInput.placeholder='https://my.feishu.cn/wiki/...';link.append(linkInput);const linkAction=document.createElement('div');linkAction.className='full';const readButton=document.createElement('button');readButton.dataset.action='read-feishu';readButton.textContent='读取飞书正文';linkAction.append(readButton);editor.querySelector('#ai-source').closest('label').before(link,linkAction);
  showImportTools(false);
 }
 if(section==='backup')editor.innerHTML=backupForm();
 if(section==='updates'){const u=updateState,current=u?.active==='bundled'?u?.imageVersion:u?.active;editor.innerHTML=`<section class="panel"><h2>从 GitHub 更新源码</h2><p class="muted">固定更新源：sauey41/trip-app · main</p><p>当前版本：<code>${esc(current?.slice(0,12)||'加载中')}</code></p>${u?.latest?`<p>最新版本：<code>${esc(u.latest.slice(0,12))}</code></p>`:''}<p class="helper">下载源码、运行测试，再切换版本。启动失败自动回退；行程、附件与密码保留。切换期间短暂不可用，完成后需重新登录。Node.js、依赖或启动器升级仍需更新镜像。</p><div class="toolbar"><button data-action="check-update" ${!u?.enabled?'disabled':''}>检查更新</button><button class="primary" data-action="apply-update" ${!u?.latest||u.latest===current?'disabled':''}>更新到此版本</button><button data-action="rollback" ${!u?.previous?'disabled':''}>回退上一版本</button></div><p id="update-progress" role="status">${esc(u?.update?.message||(!u?.enabled?'此功能需使用新版 Docker 启动器。':'尚未检查更新。'))}</p></section>`;}
 for(const e of editor.querySelectorAll('details'))if(opened.has(e.dataset.id))e.open=true;
 const nav=document.querySelector('#sections');
 const selected=nav.querySelector('.active');
 if(selected&&nav.scrollWidth>nav.clientWidth){
  const offset=selected.getBoundingClientRect().left-nav.getBoundingClientRect().left;
  if(offset<0||offset+selected.offsetWidth>nav.clientWidth)nav.scrollLeft+=offset;
 }
 const strip=editor.querySelector('.day-strip');
 if(strip){
  strip.scrollLeft=stripLeft;
  const active=strip.querySelector('.active');
  if(active){
   const offset=active.getBoundingClientRect().left-strip.getBoundingClientRect().left;
   if(offset<0||offset+active.offsetWidth>strip.clientWidth)strip.scrollLeft+=offset;
  }
 }
}
function fresh(path){const base={id:uid(),title:'新项目'};if(path==='days')return {id:uid(),date:'',city:'新的一天',cityEn:'',theme:'',intro:'',stops:[]};if(path.endsWith('.stops'))return {...base,title:'',time:'',endTime:'',titleEn:'',kind:'walk',status:'planned',progress:'upcoming',progressUpdatedAt:'',progressUpdatedBy:'',layout:'standard',shops:[],description:'',transport:'',tips:'',alternative:'',location:'',url:'',cost:'',source:'',extensions:[],preparations:[],photos:[]};if(path==='bookings')return {...base,ownerId:session.userId||'legacy-owner',visibility:'private',visibleTo:[],kind:'food',date:'',endDate:'',time:'',status:'pending',used:false,reference:'',location:'',cost:'',notes:'',url:'',attachment:null};if(path==='tickets')return {...base,ownerId:session.userId||'legacy-owner',visibility:'private',visibleTo:[],kind:'flight',date:'',endDate:'',time:'',status:'pending',reference:'',location:'',cost:'',notes:'',url:'',attachment:null};if(path==='checklist')return {...base,group:'出行准备',done:false,notes:''};return {...base,body:'',url:''};}
async function confirmAction(text){const dialog=document.querySelector('#confirm-dialog');document.querySelector('#confirm-text').textContent=text;dialog.showModal();return new Promise(resolve=>{document.querySelector('#confirm-action').onclick=()=>{dialog.close();resolve(true);};document.querySelector('#cancel-action').onclick=()=>{dialog.close();resolve(false);};dialog.oncancel=()=>resolve(false);});}
async function readFeishuLink(url){if(!url.trim())throw new Error('请先填写飞书知识库链接。');if(aiSource.trim()&&!onlyLink(aiSource)&&!await confirmAction('用飞书正文替换当前导入原文？'))return;notify('正在以访客方式读取飞书文档…');const result=await api('/api/ai/source',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({url})});aiLink=url;aiSource=result.source;aiPreview=null;render();notify(`已读取「${result.title}」的 ${result.characters} 字正文及 ${result.photos||0} 张文档内图片。请核对后按模板预览或使用 MiMo 分类。`);}
editor.addEventListener('input',e=>{const path=e.target.dataset.routeStop;if(!path)return;const option=get(path),ids=new Set(option.stopIds);if(e.target.checked)ids.add(e.target.value);else ids.delete(e.target.value);option.stopIds=[...ids];markDirty();render();});
editor.addEventListener('input',e=>{const path=e.target.dataset.recordAudience;if(!path)return;const record=get(path),members=new Set(record.visibleTo||[]);if(e.target.checked)members.add(e.target.value);else members.delete(e.target.value);record.visibleTo=[...members];markDirty();});
editor.addEventListener('input',e=>{if(!['theme-mode','theme-preset','theme-color','theme-hex'].includes(e.target.id))return;const settings=normalizeTheme(trip.appearance);if(e.target.id==='theme-mode')settings.mode=e.target.value;if(e.target.id==='theme-preset')settings.preset=e.target.value;if(['theme-color','theme-hex'].includes(e.target.id)){if(!/^#[a-f0-9]{6}$/i.test(e.target.value)){e.target.setCustomValidity('请输入六位 HEX 色值，例如 #326B91');return;}e.target.setCustomValidity('');settings.color=e.target.value.toLowerCase();editor.querySelector('#theme-color').value=settings.color;editor.querySelector('#theme-hex').value=settings.color;}trip.appearance=settings;markDirty();const result=applyTripTheme(trip);editor.querySelector('#theme-preview-name').textContent=result.name;editor.querySelector('.appearance-panel').closest('.edit-group').querySelector('summary small').textContent=result.name;editor.querySelector('#theme-preset-field').hidden=settings.mode!=='preset';editor.querySelector('#theme-custom-field').hidden=settings.mode!=='custom';});

editor.addEventListener('input',event=>{
 const {stopLinkPath,resourceKey,linkRow,linkField,autoNavigation}=event.target.dataset;
 if(autoNavigation){
  const stop=get(autoNavigation);
  if(event.target.checked)delete stop.noAutoNavigation;else stop.noAutoNavigation=true;
  markDirty();return;
 }
 if(!stopLinkPath)return;
 const stop=get(stopLinkPath),rows=managedStopLinks(stop,resourceKey);
 rows[Number(linkRow)][linkField]=event.target.value;
 (stop.linkEdits??={})[resourceKey]=rows;
 markDirty();
});
function refreshScheduleLabel(input){
 const path=input.dataset.path;
 if(!path||section!=='days')return;
 const row=input.closest('.schedule-row');
 if(row&&path.endsWith('.timing.label'))row.querySelector('[data-timing-label]').textContent='弹性时段 · '+input.value;
 if(row&&(input.hasAttribute('data-stop-title')||path.endsWith('.time'))){
  const stop=get(path.slice(0,path.lastIndexOf('.')));
  for(const button of editor.querySelectorAll('[data-edit-branch-stop]')){
   if(button.dataset.editBranchStop!==stop.id)continue;
   const name=button.previousElementSibling;
   name.querySelector('time').textContent=stop.time||'待定';
   name.replaceChildren(name.querySelector('time'),stop.title);
  }
  for(const choice of editor.querySelectorAll('[data-route-stop]')){
   if(choice.value===stop.id)choice.nextElementSibling.textContent=(stop.time||'待定')+' · '+stop.title;
  }
 }
 if(path.includes('.options.')&&path.endsWith('.title')){
  const option=get(path.slice(0,-6));
  for(const details of editor.querySelectorAll('.schedule-details')){
   const label=details.parentElement.querySelector('[data-option-label]');
   if(label&&option.stopIds.includes(details.dataset.id))label.textContent=input.value;
  }
 }
}
function openEditor(target){
 for(let node=target;node;node=node.parentElement){
  if(node.tagName==='DETAILS')node.open=true;
 }
}
function focusCardField(row,path,stop,key){
 let control;
 if(key.startsWith('#')){
  const group=Array.from(row.querySelectorAll('details[data-id]')).find(el=>el.dataset.id===stop.id+'-'+key.slice(1));
  if(group){
   openEditor(group);
   control=group.querySelector('[data-link-field="title"]')||
    group.querySelector('[data-action="upload-photo"]')||
    group.querySelector('input:not([type=hidden]),textarea,button')||group.querySelector('summary');
  }
 }else{
  control=row.querySelector('[data-path="'+path+'.'+key+'"]');
 }
 if(!control)control=row.querySelector('[data-stop-title]');
 openEditor(control);
 control.focus({preventScroll:true});
 control.scrollIntoView({block:'center'});
}

function previewStation(button){
 const path=button.dataset.previewStop;
 const current=get(path);
 const draft=structuredClone(current);
 const warning=button.parentElement.querySelector('[role="alert"]');
 warning.textContent='';
 for(const [key,rows] of Object.entries(draft.linkEdits||{})){
  try{writeStopResourceRows(draft,key,rows,uid);}
  catch(error){
   warning.textContent=error.message;
   focusCardField(button.closest('.schedule-row'),path,current,'#resource-'+key);
   return;
  }
 }
 const day=trip.days[dayIndex];
 const updated={...day,stops:day.stops.map(stop=>stop===current?draft:stop)};
 showCardPreview({day:updated,stop:draft,tripId,onEdit:key=>focusCardField(button.closest('.schedule-row'),path,current,key)});
}

function editResult(row){
 ++epoch;
 section=row.section==='pending'?'days':row.section;
 if(section==='days')dayIndex=row.dayIndex;
 render();
 revealEditor(row.id);
 if(!row.prep)return;
 if(row.group){
  revealEditor(row.prep);
 }else{
  const stopIndex=trip.days[dayIndex].stops.findIndex(stop=>stop.id===row.id);
  const stop=trip.days[dayIndex].stops[stopIndex];
  const prepIndex=stop.preparations.findIndex(item=>item.id===row.prep);
  const input=editor.querySelector('[data-path="days.'+dayIndex+'.stops.'+stopIndex+'.preparations.'+prepIndex+'.title"]');
  if(input){
   openEditor(input);
   input.focus({preventScroll:true});
   input.scrollIntoView({block:'center'});
  }
 }
}
createTripFinder({
 button:document.querySelector('.trip-find-trigger'),getTrip:()=>!locked&&trip,onChoose:editResult
});
function revealEditor(id,path,scroll=true){
 const target=[...editor.querySelectorAll('details[data-id]')].find(el=>el.dataset.id===id);
 if(!target)return;
 openEditor(target);
 const focus=path?target.querySelector('[data-path="'+path+'"]'):target.querySelector('summary');
 if(scroll)(target.closest('.schedule-row')||target).scrollIntoView({block:'start'});
 focus?.focus({preventScroll:true});
}
editor.addEventListener('input',event=>{
 const {path,branchNote}=event.target.dataset;
 if(!path)return;
 if(branchNote){
  const value=get(path);
  const parts=branchNoteParts(value);
  parts[branchNote]=event.target.value.trim();
  assign(path,[parts.timing?'选择时机：'+parts.timing:'',parts.next].filter(Boolean).join('\n'));
  markDirty();
  return;
 }
 const summary=editor.querySelector('[data-branch-heading="'+path+'"]');
 if(summary)summary.textContent=event.target.value.trim()||summary.dataset.fallback;
 const check=path.endsWith('.done')&&event.target.closest('.branch-check-editor')?.querySelector('[data-check-state]');
 if(check)check.textContent=event.target.checked?'已确认':'待确认';
});
editor.addEventListener('input',e=>{if(e.target.dataset.branchNote)return;if(e.target.id.startsWith('partial-')){const values={'partial-date':'partialDate','partial-start':'partialStart','partial-end':'partialEnd','partial-mode':'partialMode','partial-source':'partialSource'};const field=values[e.target.id];if(field){if(field==='partialDate')partialDate=e.target.value;if(field==='partialStart')partialStart=e.target.value;if(field==='partialEnd')partialEnd=e.target.value;if(field==='partialMode')partialMode=e.target.value;if(field==='partialSource')partialSource=e.target.value;partialPreview=null;partialPlan=null;editor.querySelector('#partial-preview')?.remove();return;}}if(e.target.id==='ai-link'){aiLink=e.target.value;aiPreview=null;editor.querySelector('#ai-preview')?.remove();return;}if(e.target.id==='ai-source'){aiSource=e.target.value;aiPreview=null;editor.querySelector('#ai-preview')?.remove();editor.querySelector('#ai-source-status').textContent=sourceStatus();return;}const path=e.target.dataset.path;if(!path)return;assign(path,e.target.type==='checkbox'?e.target.checked:e.target.value);markDirty();refreshScheduleLabel(e.target);if(['cityTo','title'].includes(path)){const theme=applyTripTheme(trip);const name=editor.querySelector('#theme-preview-name');if(name){name.textContent=theme.name;name.closest('.edit-group').querySelector('summary small').textContent=theme.name;}}if(path.endsWith('.layout')||path.endsWith('.visibility')||path.includes('.routeGroups.')&&/\.(?:kind|selectedOptionId)$/.test(path))render();});
editor.addEventListener('input',e=>{if(!e.target.dataset.path?.endsWith('.done'))return;const count=pendingPreparationCount(trip);const badge=document.querySelector('[data-section="checklist"] small'),summary=editor.querySelector('[data-pending-preps]');if(badge)badge.textContent=count;if(summary)summary.textContent=count;});
editor.addEventListener('input',e=>{const path=e.target.dataset.memory;if(!path||!memory)return;const pieces=path.split('.');if(pieces[0]==='days')memory.draft.days[Number(pieces[1])][pieces[2]]=e.target.value;else memory.draft[path]=e.target.value;memoryDirty=true;editor.querySelector('.memory-intro .helper').textContent='有未保存的脚本修改';});
document.querySelector('#sections').addEventListener('click',async e=>{
 const b=e.target.closest('[data-section]');
 if(!b||locked||!trip&&b.dataset.section!=='trips')return;
 const ticket=++epoch;
 section=b.dataset.section;notify('');
 if(section==='sharing')shareState=null;
 if(section==='memories'&&!memoryDirty)memory=null;
 render();
 const tasks={
  sharing:['/api/trips/'+tripId+'/shares',v=>shareState=v],
  users:['/api/users',v=>users=v.users],
  memories:['/api/trips/'+tripId+'/memories',v=>memory=v],
  updates:['/api/update',v=>updateState=v],
  backup:['/api/backup',v=>backupState=v],
  ai:['/api/ai/settings',v=>aiSettings=v]
 };
 if(section==='memories'&&memoryDirty||section==='ai'&&!canClassify())return;
 const task=tasks[section];
 if(!task)return;
 try{
  const data=await api(task[0]);
  if(ticket!==epoch)return;
  task[1](data);
  if(section==='ai'){
   const model=editor.querySelector('#mimo-model');
   if(model&&!model.dataset.edited)model.value=data.model;
   const key=editor.querySelector('#mimo-key');
   if(key)key.placeholder=data.configured?'已保存，留空表示不更改':'在此输入 API Key';
  }else if(section!=='backup'||!editor.querySelector('[data-edited]'))render();
 }catch(error){if(ticket===epoch)notify(error.message,true);}
});
editor.addEventListener('input',e=>{
 if(e.target.id==='mimo-model'||e.target.id.startsWith('backup-'))e.target.dataset.edited='true';
});
document.querySelector('#trip-selector').addEventListener('change',async e=>{const next=e.target.value;e.target.value=tripId;await switchTrip(next);});
async function refreshTrips(){const result=await api('/api/trips');tripList=result.trips.filter(t=>t.permission==='owner'||t.permission==='edit');return result;}
async function switchTrip(id){if(locked||id===tripId)return;if((unsaved()||aiSource||partialSource)&&!await confirmAction('当前旅行有未保存的修改，仍要切换吗？'))return;lock(true);try{if(session.role==='owner'&&tripList.find(t=>t.id===id)?.permission==='owner')await api('/api/trips/active',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({id})});await load(id,true);notify('已切换到所选旅行。');}catch(e){notify(e.message,true);}finally{lock(false);}}
editor.addEventListener('keydown',event=>{
 if(event.key!=='Enter'||event.isComposing||!event.target.matches('[data-stop-title]'))return;
 event.preventDefault();
 const row=event.target.closest('.schedule-row');
 const next=row.nextElementSibling;
 if(!event.target.value.trim())return;
 if(next)next.querySelector('[data-stop-title]').focus();
 else editor.querySelector('.schedule-actions [data-action="add"]').click();
});
editor.addEventListener('click',async e=>{
 if(locked)return;
 const preview=e.target.closest('[data-preview-stop]');
 if(preview){previewStation(preview);return;}
 const collapse=e.target.closest('[data-collapse-edit]');
 if(collapse){
  const card=collapse.closest('details[data-id]');if(!card)return;
  card.open=false;
  (card.closest('.schedule-row')||card).scrollIntoView({block:'start'});
  card.querySelector('summary')?.focus({preventScroll:true});
  return;
 }
 const editStop=e.target.closest('[data-edit-branch-stop]');
 if(editStop){revealEditor(editStop.dataset.editBranchStop);return;}
 const check=e.target.closest('[data-check-day]');
 if(check){
  section='days';dayIndex=Number(check.dataset.checkDay);render();
  const target=[...editor.querySelectorAll('details[data-id]')].find(el=>el.dataset.id===check.dataset.target);
  if(target)revealEditor(target.dataset.id);
  else editor.querySelector('.day-strip')?.scrollIntoView({block:'center'});
  return;
 }
 const guide=e.target.closest('[data-guide]');
 if(guide){await guideAction(guide,section==='partial');return;}
 const day=e.target.closest('[data-day]');if(day){dayIndex=Number(day.dataset.day);render();return;}const b=e.target.closest('[data-action]');if(!b)return;const {action,path}=b.dataset,index=Number(b.dataset.index);
 const exclusive=['grant-share','change-share','remove-share','approve-user','remove-user','new-trip','delete-trip','reload','ai-new-trip','ai-merge','partial-apply','backup-now','backup-save','backup-refresh','backup-test','memory-refresh','memory-save','save-ai-key','read-feishu'].includes(action);
 if(exclusive)lock(true);
 try{
  if(action==='add-route-group'){const day=get(path);day.routeGroups??=[];if(day.routeGroups.length>=12)throw new Error('一天最多 12 个分支');const id=uid();day.routeGroups.push({id,title:'路线选择',time:'',kind:'choice',mergeNote:'',preparations:[],selectedOptionId:'',choiceLog:[],options:[{id:uid(),title:'Plan A',condition:'',stopIds:[]},{id:uid(),title:'Plan B',condition:'',stopIds:[]}]});markDirty();render();revealEditor(id+'-settings',path+'.routeGroups.'+(day.routeGroups.length-1)+'.title');return;}
  if(action==='add-decision-link'){
   const group=get(path);group.decisionLinks??=[];
   if(group.decisionLinks.length>=8)throw new Error('每组参考链接最多 8 条。');
   const index=group.decisionLinks.length,view=b.closest('details[data-id]')?.dataset.id;
   group.decisionLinks.push({title:'',url:''});markDirty();render();
   if(view)revealEditor(view,path+'.decisionLinks.'+index+'.title');
   return;
  }
  if(action==='remove-decision-link'){get(path).decisionLinks.splice(index,1);markDirty();render();return;}
  if(action==='add-branch-check'){
   const group=get(path);group.preparations??=[];
   if(group.preparations.length>=30)throw new Error('一个分支最多 30 条确认事项。');
   const item={id:uid(),title:'',done:false},index=group.preparations.length;
   group.preparations.push(item);markDirty();render();
   revealEditor(item.id,path+'.preparations.'+index+'.title');return;
  }
  if(action==='add-route-option'){if(get(path).options.length>=6)throw new Error('一个分支最多 6 个方案。');const group=get(path),index=group.options.length,option={id:uid(),title:'备选方案',condition:'',stopIds:[]};group.options.push(option);markDirty();render();revealEditor(option.id,path+'.options.'+index+'.title');return;}
  if(action==='remove-route-option'){const group=get(path);if(group.options.length<=2)return;const removed=group.options.splice(index,1)[0];if(group.selectedOptionId===removed.id)group.selectedOptionId='';markDirty();render();return;}
  if(action==='remove-route-group'){if(!await confirmAction('取消此分组？其中的节点会回到共同主线，分组的选择前确认事项会一并移除，保存后生效。'))return;get(path).routeGroups.splice(index,1);markDirty();render();return;}
  if(action==='grant-share'||action==='change-share'||action==='remove-share'){const userId=action==='grant-share'?editor.querySelector('#share-user')?.value:b.dataset.id;if(!userId)throw new Error('请先选择已批准的成员');if(action==='remove-share'){
   if(dirty)throw new Error('请先保存行程修改后再撤销成员。');
   if(!await confirmAction('撤销该成员的访问权限？指定给这位成员的资料也会取消授权。'))return;
  }
  if(action==='remove-share')await api(`/api/trips/${tripId}/shares/${userId}`,{method:'DELETE',headers:{'X-CSRF-Token':session.csrf}});else{const permission=action==='grant-share'?editor.querySelector('#share-permission').value:editor.querySelector(`[data-share-level="${userId}"]`).value;await api(`/api/trips/${tripId}/shares/${userId}`,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({permission})});}if(action==='remove-share'){
   const current=await api('/api/trips/'+tripId);
   trip=current.trip;revision=current.revision;partialPlan=partialPreview=null;
  }
  shareState=await api('/api/trips/'+tripId+'/shares');participants=(await api('/api/trips/'+tripId+'/participants')).participants;render();notify(action==='remove-share'?'已撤销该成员的旅行访问权限。':action==='grant-share'?'旅行已分享，成员现在可以看到这趟旅行。':'分享权限已更新。');return;}
  if(action==='backup-test'||action==='backup-save'){b.disabled=true;const input=backupInput(),url=action==='backup-test'?'/api/backup/test':'/api/backup/config';notify(action==='backup-test'?'正在从应用服务器连接数据库…':'正在验证连接并保存备份目标…');const result=await api(url,{method:action==='backup-test'?'POST':'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(input)});if(action==='backup-save'){backupState=result;render();notify('数据库连接已保存，正在创建完整备份。请刷新状态确认成功。');}else{b.disabled=false;notify('数据库连接成功；点击“保存连接并备份”才会切换备份目标。');}return;}
  if(action==='backup-now'){b.disabled=true;await api('/api/backup/run',{method:'POST',headers:{'X-CSRF-Token':session.csrf}});backupState=await api('/api/backup');editor.querySelector('#backup-status').innerHTML=backupSummary();notify('已开始备份。稍后点击“刷新状态”查看结果。');return;}
  if(action==='backup-refresh'){backupState=await api('/api/backup');editor.querySelector('#backup-status').innerHTML=backupSummary();notify('已刷新备份状态。');return;}
  if(action==='memory-save'){if(!memory)throw new Error('请先加载旅行回忆。');const result=await api('/api/trips/'+tripId+'/memories',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({revision:memory.revision,draft:memory.draft})});memory.revision=result.revision;memory.updatedAt=result.updatedAt;memoryDirty=false;render();notify('攻略脚本已保存。');return;}
  if(action==='memory-refresh'){if(memoryDirty&&!await confirmAction('重新生成会替换当前未保存的脚本内容，确定继续吗？'))return;const result=await api('/api/trips/'+tripId+'/memories/preview',{method:'POST',headers:{'X-CSRF-Token':session.csrf}});memory=await api('/api/trips/'+tripId+'/memories');memory.draft=result.draft;memoryDirty=true;render();notify('已根据最新行程与对话生成初稿，请核对后保存。');return;}
  if(action==='memory-export'){if(!memory)throw new Error('请先加载旅行回忆。');const d=memory.draft,markdown=`# ${d.title}\n\n${d.opening}\n\n${d.days.map(day=>`## ${day.date} · ${day.title}\n\n${day.script}`).join('\n\n')}\n\n${d.closing}\n`,url=URL.createObjectURL(new Blob([markdown],{type:'text/markdown;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`${trip.title}-旅行回忆.md`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('已导出 Markdown 脚本。');return;}
  if(action==='approve-user'||action==='remove-user'){if(action==='remove-user'&&dirty)throw new Error('请先保存当前行程修改再移除成员。');if(action==='remove-user'&&!await confirmAction('移除此成员账号？其登录将立即失效。'))return;await api('/api/users/'+b.dataset.id,{method:action==='approve-user'?'PATCH':'DELETE',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:action==='approve-user'?JSON.stringify({action:'approve'}):undefined});if(action==='remove-user'){
   const [entry,people]=await Promise.all([api('/api/trips/'+tripId),api('/api/trips/'+tripId+'/participants')]);
   participants=people.participants;trip=entry.trip;revision=entry.revision;partialPlan=partialPreview=null;shareState=null;
  }
  users=(await api('/api/users')).users;render();notify(action==='approve-user'?'成员已批准。':'成员已移除。');return;}
  if(action==='switch-trip'){await switchTrip(b.dataset.id);return;}
  if(action==='new-trip'){if((unsaved()||aiSource||partialSource)&&!await confirmAction('当前旅行有未保存的修改，仍要新建旅行吗？'))return;const created=await api('/api/trips',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({})});await load(created.id);section='overview';render();notify('新旅行已建立，请填写概览并保存。');return;}
  if(action==='delete-trip'){if(unsaved()||aiSource||partialSource)throw new Error('请先保存当前草稿或清空导入原文，再删除旅行。');if(!await confirmAction('永久删除这趟旅行的行程资料？此操作无法在后台撤销，请先导出 JSON。'))return;await api('/api/trips/'+b.dataset.id,{method:'DELETE',headers:{'X-CSRF-Token':session.csrf}});await load(b.dataset.id===tripId?undefined:tripId,true);notify('旅行已删除。附件文件仍保留在数据卷。');return;}
  if(action==='partial-organize'||action==='partial-template'){
   const local=action==='partial-template';
   if(!partialDate)throw new Error('请先选择目标日期。');
   if(dirty)throw new Error('请先保存当前手动修改，再生成局部预览。');
   if(partialSource.trim().length<20)throw new Error('请粘贴至少 20 字的该日期行程原文。');
   if(Boolean(partialStart)!==Boolean(partialEnd)||partialStart&&partialStart>partialEnd)throw new Error('请同时填写有效的开始和结束时间。');
   const ticket=++epoch,scope=partialScope(),text=partialSource;
   partialPreview=partialPlan=null;editor.querySelector('#partial-preview')?.remove();
   b.disabled=true;notify(local?'正在核对时段模板…':'MiMo 正在整理这段原文…');
   const [year,month,day]=partialDate.split('-');
   const city=(trip.days.find(item=>item.date===partialDate)?.city||trip.cityTo||'待定地点').replace(/[【】\r\n]/g,' ');
   const source=local?localSource(text,partialDate,city):hasHeader(text)?text:year+'年'+Number(month)+'月'+Number(day)+'日｜'+city+'\n'+text.trim();
   const preview=await requestPreview(source,local);
   if(ticket!==epoch||!b.isConnected)return;
   if(text!==partialSource||JSON.stringify(scope)!==JSON.stringify(partialScope())){notify('原文或范围已变化，请重新预览。',true);return;}
   for(const item of preview.trip.days)if(!item.date)item.date=partialDate;
   for(const item of [...preview.trip.bookings,...preview.trip.tickets])if(!item.date)item.date=partialDate;
   partialPlan=planPartialUpdate(trip,preview.trip,scope);partialPreview=preview;render();
   notify('局部预览已生成。核对新增、更新和移除数量后再确认写入。');
   editor.querySelector('#partial-preview')?.scrollIntoView({block:'start'});return;
  }
  if(action==='partial-apply'){if(!partialPreview||!partialPlan)throw new Error('请先生成局部预览。');if(dirty)throw new Error('当前旅行有未保存的手动修改，请先保存后再进行局部更新。');const plan=planPartialUpdate(trip,partialPreview.trip,partialScope()),c=plan.changes;if(!c.added&&!c.updated&&!c.removed&&!c.bookings.added&&!c.bookings.updated&&!c.tickets.added&&!c.tickets.updated)throw new Error('没有需要写入的变更；可改用“更新同时间节点”后重新预览。');if(partialMode==='replace'&&c.removed&&!await confirmAction(`将移除 ${c.removed} 项选定时段内的旧安排，并写入预览内容。确定继续吗？`))return;b.disabled=true;const saved=await api('/api/trips/'+tripId,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({revision,trip:plan.trip})});trip=saved.trip;revision=saved.revision;partialPreview=null;partialPlan=null;partialSource='';await refreshTrips();render();document.querySelector('#save-state').textContent='已保存 · '+new Date(saved.updatedAt).toLocaleTimeString();notify(`已更新 ${partialDate}：新增 ${c.added} 项、更新 ${c.updated} 项、移除 ${c.removed} 项。前台刷新后可查看。`);return;}
  if(action==='save-ai-key'){const apiKey=editor.querySelector('#mimo-key').value,model=editor.querySelector('#mimo-model').value.trim();aiSettings=await api('/api/ai/settings',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({apiKey,model})});editor.querySelector('#mimo-key').value='';notify(aiSettings.configured?'MiMo 设置已保存；密钥不会在页面回显。':'模型已保存；开始整理前还需填写 API Key。');return;}
  if(action==='read-feishu'){b.disabled=true;await readFeishuLink(aiLink);return;}
  if(action==='source-file'){document.querySelector('#source-file').click();return;}
  if(action==='organize'||action==='template'){
   const source=aiSource,local=action==='template';
   if(!local&&((!source.trim()&&aiLink.trim())||onlyLink(source))){
    lock(true);try{await readFeishuLink(source.trim()||aiLink);}finally{lock(false);}return;
   }
   if(!source.trim())throw new Error('请先填写行程原文。');
   if(onlyLink(source))throw new Error('请先读取链接正文。');
   if(!local&&hasHeader(source)&&!await confirmAction('这份原文已包含模板标记，可直接按模板预览。仍要发送给 MiMo 分类吗？'))return;
   const ticket=++epoch;
   aiPreview=null;editor.querySelector('#ai-preview')?.remove();b.disabled=true;
   notify(local?'正在核对模板…':'MiMo 正在自动分段分类，请稍候…');
   const result=await requestPreview(source,local);
   if(ticket!==epoch||!b.isConnected)return;
   if(source!==aiSource){notify('整理过程中原文有变化，请重新预览。',true);return;}
   aiPreview=result;render();notify(local?'模板已解析，未调用 MiMo。请核对后选择写入方式。':'分类完成，请核对日期、分支与个人资料。');
   editor.querySelector('#ai-preview')?.scrollIntoView({block:'start'});return;
  }
  if(action==='ai-new-trip'){if((unsaved()||partialSource)&&!await confirmAction('当前旅行有未保存的修改，仍要建立新旅行吗？'))return;const created=await api('/api/trips',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({trip:aiPreview.trip})});aiPreview=null;await load(created.id);section='overview';render();notify('已根据预览建立新旅行，请逐项核对。');return;}
  if(action==='ai-merge'){if(dirty)throw new Error('请先保存手动修改，再合并行程。');
   const merged=mergeTrips(trip,aiPreview.trip,session.userId||'legacy-owner');
   if(!await confirmAction('合并到「'+trip.title+'」并立即保存？合并后共 '+merged.days.length+' 天、'+merged.days.reduce((n,d)=>n+d.stops.length,0)+' 站。'))return;const saved=await api('/api/trips/'+tripId,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({revision,trip:merged})});trip=saved.trip;revision=saved.revision;dirty=false;saveButton.disabled=true;document.querySelector('#save-state').textContent='已保存 · '+new Date(saved.updatedAt).toLocaleTimeString();aiPreview=null;aiSource=aiLink='';partialPlan=partialPreview=null;dayIndex=0;section='overview';await refreshTrips();render();notify('已合并并保存到当前旅行，前台刷新后即可看到照片和行程。');return;}
  if(action==='ai-replace'){if(!await confirmAction('将预览填入当前编辑区？保存后会替换原有日程、节点图片与进度，保留原有预订和票券。'))return;const records=mergeTrips({...trip,days:[]},{...aiPreview.trip,days:[]},session.userId||'legacy-owner');
   trip={...structuredClone(aiPreview.trip),bookings:records.bookings,tickets:records.tickets,appearance:structuredClone(trip.appearance||normalizeTheme())};aiPreview=null;aiSource=aiLink='';dayIndex=0;section='overview';markDirty();render();notify('已填入编辑区；检查后点击保存修改。');return;}
  if(['check-update','apply-update','rollback'].includes(action)){if((unsaved()||aiSource||partialSource)&&action!=='check-update'){notify('请先保存行程修改，再执行系统更新。',true);return;}if(action==='check-update'){b.disabled=true;notify('正在连接 GitHub…');updateState=await api('/api/update/check',{method:'POST',headers:{'X-CSRF-Token':session.csrf}});render();notify(updateState.latest===(updateState.active==='bundled'?updateState.imageVersion:updateState.active)?'当前已是最新版本。':'发现可用源码版本。');return;}if(!await confirmAction(action==='rollback'?'回退到上一源码版本？网站将短暂重启。':'应用刚刚检查的 GitHub 源码版本？测试通过后网站将短暂重启。'))return;await api('/api/update/'+(action==='rollback'?'rollback':'apply'),{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({sha:updateState.latest})});notify('更新任务已开始，正在等待验证与切换。');clearInterval(updateTimer);updateTimer=setInterval(async()=>{try{const state=await api('/api/update');updateState={...state,latest:updateState.latest};if(section==='updates')render();if(['failed','success'].includes(state.update?.phase))clearInterval(updateTimer);}catch(e){if(e.status===401){clearInterval(updateTimer);location.href='/login?next=/admin';}}},3000);return;}
  if(action==='export'){downloadJson(tripWithLinkChanges(trip),'trip-backup.json');return;}
  if(action==='import'){document.querySelector('#import-file').click();return;}
  if(action==='reload'){if((unsaved()||aiSource||partialSource)&&!await confirmAction('放弃尚未保存的修改，重新读取服务器版本？'))return;await load(tripId);notify('已加载服务器版本。');return;}
  if(action==='upload'){attachmentTarget=path;document.querySelector('#attachment-file').click();return;}
  if(action==='move-record'){const target=path==='bookings'?'tickets':'bookings',record=get(path).splice(index,1)[0];record.kind=target==='tickets'?'admission':'visit';if(target==='bookings')record.used=false;trip[target].push(record);section=target;markDirty();render();notify(`已移至${target==='tickets'?'票券':'预订'}编辑区，请检查类型后保存。`);return;}
  if(action==='add-stop-link'||action==='remove-stop-link'){
   const stop=get(path),key=b.dataset.resource;
   if(!['map','reference'].includes(key))return;
   const rows=managedStopLinks(stop,key);
   if(action==='add-stop-link'){
    if(rows.length>=36)throw new Error('每类最多 36 条链接。');
    rows.push({title:'',url:''});
   }else{
    rows.splice(index,1);
    if(key==='map'&&!rows.length)stop.noAutoNavigation=true;
   }
   (stop.linkEdits??={})[key]=rows;
   markDirty();render();
   if(action==='add-stop-link')editor.querySelector('[data-stop-link-path="'+path+'"][data-resource-key="'+key+'"][data-link-row="'+(rows.length-1)+'"][data-link-field="url"]')?.focus();
   return;
  }
  if(action==='toggle-stop-resource'){
   const stop=get(path),resource=b.dataset.resource;
   if(!['photos','reference','map'].includes(resource))return;
   const keys=new Set(stop.hiddenResources||[]);
   if(keys.has(resource))keys.delete(resource);else keys.add(resource);
   if(keys.size)stop.hiddenResources=[...keys];else delete stop.hiddenResources;
   markDirty();render();
   editor.querySelector('[data-action="toggle-stop-resource"][data-path="'+path+'"][data-resource="'+resource+'"]')?.focus({preventScroll:true});
   return;
  }
  if(action==='upload-photo'){photoTarget=path;document.querySelector('#photo-file').click();return;}
  if(action==='add-shop'){const stop=get(path);stop.shops??=[];if(stop.shops.length>=40)throw new Error('每条行程最多 40 家店铺');stop.shops.push({name:'新店铺',detail:'',location:'',tag:''});markDirty();render();return;}
  if(action==='remove-shop'){get(path).shops.splice(index,1);markDirty();render();return;}
  if(action==='up-shop'||action==='down-shop'){const shops=get(path).shops,next=index+(action==='up-shop'?-1:1);if(next<0||next>=shops.length)return;[shops[index],shops[next]]=[shops[next],shops[index]];markDirty();render();return;}
  if(action==='add-extension'||action==='add-parallel'){const stop=get(path);stop.extensions??=[];if(stop.extensions.length>=30)throw new Error('每条行程最多 30 项扩展');stop.extensions.push({id:uid(),title:action==='add-parallel'?'同行分组｜新分组':'新扩展',body:''});markDirty();render();return;}
  if(action==='remove-extension'){get(path).extensions.splice(index,1);markDirty();render();return;}
  if(action==='add-prep'){const stop=get(path);stop.preparations??=[];if(stop.preparations.length>=30)throw new Error('每条行程最多 30 项准备事项');stop.preparations.push({id:uid(),title:'新准备事项',done:false});markDirty();render();return;}
  if(action==='remove-prep'){get(path).preparations.splice(index,1);markDirty();render();return;}
  if(action==='remove-photo'){get(path).photos.splice(index,1);markDirty();render();return;}
  if(action==='detach'){if(!await confirmAction('移除此记录的附件关联？文件仍保留在数据卷中。'))return;get(path).attachment=null;}
  else{const list=get(path);
   if(action==='add'){if(path.endsWith('.stops')&&list.length>=200)throw new Error('一天最多安排 200 站。');list.push(fresh(path));if(path==='days')dayIndex=list.length-1;}
   if(action==='remove'){if(!await confirmAction('删除这一项及其包含的内容？保存后生效。'))return;list.splice(index,1);if(path.endsWith('.stops'))pruneRouteGroups(get(path.slice(0,-6)));}
   if(action==='copy'&&path==='days'){list.splice(index+1,0,copyDayWithBranches(list[index],uid));dayIndex=index+1;markDirty();render();return;}
   if(action==='copy'){const copy=structuredClone(list[index]);
    if(path.endsWith('.stops')){
     copy.progress='upcoming';copy.progressUpdatedAt=copy.progressUpdatedBy='';if(copy.status==='done')copy.status='planned';
     delete copy.travelEstimate;
     for(const p of copy.preparations||[])p.done=false;
    }else if(['bookings','tickets'].includes(path)){
     copy.visibility='private';copy.visibleTo=[];copy.used=false;
    }copy.id=uid();if(copy.stops)copy.stops.forEach(s=>{s.id=uid();s.progress='upcoming';s.progressUpdatedAt='';s.progressUpdatedBy='';s.preparations?.forEach(p=>p.id=uid());s.extensions?.forEach(ext=>ext.id=uid());});else {copy.preparations?.forEach(p=>p.id=uid());copy.extensions?.forEach(ext=>ext.id=uid());}list.splice(index+1,0,copy);if(path==='days')dayIndex=index+1;}
   if(action==='up'||action==='down'){const next=index+(action==='up'?-1:1);[list[index],list[next]]=[list[next],list[index]];if(path==='days')dayIndex=next;}
  }
  markDirty();render();if(action==='add'&&path==='days'){
   revealEditor(get(path).at(-1).id+'-day','days.'+dayIndex+'.date');
  }else if(action==='add'&&path.endsWith('.stops')){
   const title=editor.querySelector('.schedule-row:last-child [data-stop-title]');
   title.scrollIntoView({block:'center'});
   title.focus({preventScroll:true});
   title.select();
  }else if(action==='add'){const el=editor.querySelector(`details[data-id="${get(path).at(-1).id}"]`);if(el){el.open=true;el.scrollIntoView({block:'nearest'});}}
 }catch(e){notify(e.message,true);}
 finally{if(exclusive)lock(false);if(b.isConnected)b.disabled=false;}
});
function missingText(value){
 return !value?.trim();
}
function missingLink(links,path){
 for(const [index,item] of (links||[]).entries()){
  const base=path+'.decisionLinks.'+index;
  if(missingText(item.title))return [base+'.title','请填写链接的按钮名称。'];
  if(!safeUrl(item.url))return [base+'.url','请填写完整的网址，或移除这条链接。'];
 }
}
function checkDayFields(day,index){
 const path='days.'+index;
 if(missingText(day.city))return [path+'.city','请填写当天的城市或路线。'];
 for(const [i,stop] of day.stops.entries()){
  const base=path+'.stops.'+i;
  if(missingText(stop.title))return [base+'.title','请填写第 '+(i+1)+' 站的地点或安排。'];
  for(const [key,fieldName,label] of [['preparations','title','准备内容'],['extensions','title','折叠标题'],['shops','name','店铺名称']]){
   const row=stop[key]?.findIndex(item=>missingText(item[fieldName]))??-1;
   if(row>=0)return [base+'.'+key+'.'+row+'.'+fieldName,'请填写'+label+'，或删除这个空白项。'];
  }
  if(stop.timing&&missingText(stop.timing.label))return [base+'.timing.label','请填写前台参考时段。'];
 }
 for(const [i,group] of (day.routeGroups||[]).entries()){
  const base=path+'.routeGroups.'+i;
  if(missingText(group.title))return [base+'.title','请填写分支名称。'];
  const common=missingLink(group.decisionLinks,base);
  if(common)return common;
  for(const [k,item] of (group.preparations||[]).entries()){
   const check=base+'.preparations.'+k;
   if(missingText(item.title))return [check+'.title','请填写要确认的事项。'];
   const link=missingLink(item.decisionLinks,check);
   if(link)return link;
  }
  const option=group.options.findIndex(o=>missingText(o.title));
  if(option>=0)return [base+'.options.'+option+'.title','请填写方案名称。'];
 }
}
function checkRequiredFields(){
 if(missingText(trip.title))return ['title','请填写旅行名称。'];
 if(trip.startDate&&trip.endDate&&trip.startDate>trip.endDate)return ['endDate','结束日期不能早于开始日期。'];
 for(const [index,day] of trip.days.entries()){
  const issue=checkDayFields(day,index);
  if(issue)return issue;
 }
 for(const type of ['bookings','tickets']){
  for(const [index,item] of trip[type].entries()){
   const path=type+'.'+index;
   if(missingText(item.title))return [path+'.title','请填写'+(type==='bookings'?'预订':'票券')+'名称。'];
   if(item.url?.trim()&&!safeUrl(item.url))return [path+'.url','请填写完整的订单或官网链接。'];
  }
 }
}
function showFieldError(path,text,selector){
 const [area,index]=path.split('.');
 ++epoch;
 section=['days','bookings','tickets'].includes(area)?area:'overview';
 if(section==='days')dayIndex=Number(index);
 render();
 const input=editor.querySelector(selector||'[data-path="'+path+'"]');
 if(!input){showSaveResult(text,true);return;}
 openEditor(input);
 input.setAttribute('aria-invalid','true');
 const error=document.createElement('span');
 error.className='field-warning';
 error.id='field-warning';
 error.setAttribute('role','alert');
 error.textContent=text;
 input.setAttribute('aria-describedby',error.id);
 input.after(error);
 input.addEventListener('input',()=>{
  error.remove();
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
 },{once:true});
 input.focus({preventScroll:true});
 input.scrollIntoView({block:'center'});
}
function showSaveResult(text,failed=false){
 const status=document.querySelector('#save-feedback');
 status.textContent=text;
 status.classList.toggle('save-failed',failed);
 clearTimeout(saveTimer);
 saveTimer=setTimeout(()=>status.textContent='',failed?9000:3000);
}
let saveTimer;
document.addEventListener('keydown',event=>{
 if(event.key.toLowerCase()!=='s'||!(event.ctrlKey||event.metaKey)||event.altKey||event.isComposing)return;
 if(document.querySelector('dialog[open]'))return;
 event.preventDefault();
 if(!saveButton.disabled)saveButton.click();
});
saveButton.addEventListener('click',async()=>{
 if(!dirty||saving||locked)return;
 notify('');
 document.querySelector('#save-feedback').textContent='';
 const issue=checkRequiredFields();
 if(issue){showFieldError(...issue);return;}
 const color=editor.querySelector('#theme-hex');
 if(trip.appearance?.mode==='custom'&&color&&!color.checkValidity()){
  openEditor(color);color.reportValidity();return;
 }
 let nextTrip;
 try{nextTrip=tripWithLinkChanges(trip);}
 catch(error){
  if(error.fieldPath)showFieldError(error.fieldPath,error.message,error.selector);
  else showSaveResult(error.message,true);
  return;
 }
 for(const day of nextTrip.days)for(const stop of day.stops){
  if(stop.mapLink&&!googlePlaceLink(stop.mapLink.trim())){
   showSaveResult('「'+stop.title+'」的地图链接无效，请使用 Google 地图链接。',true);return;
  }
 }
 const snapshot=version;
 saving=true;
 lock(true);
 saveButton.textContent='保存中…';
 try{
  const result=await api('/api/trips/'+tripId,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({revision,trip:nextTrip})});
  revision=result.revision;
  if(snapshot===version){
   trip=result.trip;
   dirty=false;
   document.querySelector('#save-state').textContent='已保存 · '+new Date(result.updatedAt).toLocaleTimeString();
  }
  const refreshed=await refreshTrips().then(()=>true,()=>false);
  render();
  showSaveResult(refreshed?'修改已保存':'修改已保存，旅行列表暂时无法刷新。');
 }catch(error){
  notify(error.message,true);
  showSaveResult(error.message,true);
 }finally{
  saving=false;saveButton.textContent='保存修改';lock(false);
 }
});

document.querySelector('#import-file').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f||locked)return;lock(true);try{if(f.size>2*1024*1024)throw new Error('JSON 文件不能超过 2 MB');const parsed=JSON.parse(await f.text());const result=await api('/api/validate',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(parsed.trip||parsed)});if(!await confirmAction('用备份替换当前编辑内容？导入后仍需点击保存。'))return;trip=result.trip;dayIndex=0;markDirty();render();notify('已导入编辑区，请检查后保存。');}catch(e){notify(e.message,true);}finally{lock(false);}});
document.querySelector('#attachment-file').addEventListener('change',async e=>{const f=e.target.files[0],target=attachmentTarget;e.target.value='';if(!f||!target||locked)return;lock(true);try{if(f.size>12*1024*1024)throw new Error('附件不能超过 12 MB');const record=get(target);notify('正在上传附件…');const a=await api('/api/attachments?trip='+encodeURIComponent(tripId),{method:'POST',headers:{'X-CSRF-Token':session.csrf,'X-File-Name':encodeURIComponent(f.name)},body:f});record.attachment=a;markDirty();render();notify('附件已上传，请保存关联。');}catch(e){notify(e.message,true);}finally{lock(false);}});
document.querySelector('#photo-file').addEventListener('change',async e=>{const files=[...e.target.files],target=photoTarget;e.target.value='';if(!files.length||!target||locked)return;lock(true);let changed=false;try{const stop=get(target);stop.photos??=[];if(stop.photos.length+files.length>20)throw new Error('每条行程最多 20 张参考图');for(const f of files){if(f.size>12*1024*1024)throw new Error('单张图片不能超过 12 MB');notify(`正在上传 ${f.name}…`);const a=await api('/api/attachments?trip='+encodeURIComponent(tripId),{method:'POST',headers:{'X-CSRF-Token':session.csrf,'X-File-Name':encodeURIComponent(f.name)},body:f});if(a.id.endsWith('.pdf'))throw new Error('图片参考只支持 PNG / JPG');stop.photos.push({...a,caption:''});changed=true;}markDirty();render();notify('图片已上传并关联，请保存修改。');}catch(error){if(changed){markDirty();render();}notify(error.message+(changed?' 已上传部分仍需保存。':''),true);}finally{lock(false);}});
document.querySelector('#source-file').addEventListener('change',async e=>{
 const f=e.target.files[0];e.target.value='';if(!f||locked)return;
 lock(true);
 try{
  let text,warning='';
  if(/\.docx$/i.test(f.name)){
   if(!canClassify())throw new Error('此账号请粘贴 Word 正文，或选择 TXT / Markdown 文件。');
   if(f.size>20*1024*1024)throw new Error('Word 文件不能超过 20 MB');
   const result=await api('/api/ai/source-file',{method:'POST',headers:{'X-CSRF-Token':session.csrf},body:f});
   text=result.source;warning=result.warnings.join(' ');
  }else{
   if(f.size>320000)throw new Error('文本文件不能超过 320 KB');
   text=await f.text();
  }
  if(!text?.trim()||text.length>80000)throw new Error('请选择含有正文且不超过 80000 字的文件。');
  if(aiSource.trim()&&!await confirmAction('用所选文件替换当前导入原文？'))return;
  aiSource=text;aiPreview=null;aiLink='';render();notify('已读取正文，请核对后预览。'+warning);
 }catch(error){notify(error.message,true);}finally{lock(false);}
});
document.querySelector('#logout').addEventListener('click',async()=>{if((unsaved()||aiSource||partialSource)&&!await confirmAction('有未保存的修改或导入原文，仍要退出？'))return;try{await api('/api/logout',{method:'POST',headers:{'X-CSRF-Token':session.csrf}});dirty=false;memoryDirty=false;location.href='/login';}catch(e){notify(e.message,true);}});
window.addEventListener('beforeunload',e=>{if(unsaved()||aiSource||partialSource){e.preventDefault();e.returnValue='';}});
wireAttachmentPreview();
async function load(id,overview=false,stopId=''){
 ++epoch;
 const listing=await refreshTrips();
 if(id&&!tripList.some(t=>t.id===id))throw new Error('当前账号没有这趟旅行的编辑权限，或旅行已被删除。请返回我的旅行重新选择。');
 const chosen=tripList.some(t=>t.id===id)?id:tripList.find(t=>t.id===listing.activeTripId)?.id||tripList[0]?.id;
 const [result,members]=chosen?await Promise.all([api('/api/trips/'+chosen),api('/api/trips/'+chosen+'/participants')]):[null,null];
 tripId=result?.id||null;trip=result?.trip||null;tripPermission=result?.permission||null;
 participants=members?.participants||[];revision=result?.revision||0;
 dirty=false;memoryDirty=false;memory=shareState=null;
 partialPreview=partialPlan=aiPreview=null;partialSource=aiLink=aiSource='';
 attachmentTarget=photoTarget=null;dayIndex=0;version++;
 partialDate=trip?missingDate():'';partialStart=partialEnd='';partialMode='add';
 saveButton.disabled=true;
 if(!trip)section='trips';
 else if(overview||!visibleSections().some(([id])=>id===section))section='overview';
 document.querySelector('#save-state').textContent=!result?'':result.updatedAt?'已保存 · '+new Date(result.updatedAt).toLocaleString():'尚未创建行程';
 document.querySelector('[data-front-link]').href=chosen?tripPath(chosen):'/';
 const target=stopId&&trip?trip.days.findIndex(day=>day.stops.some(stop=>stop.id===stopId)):-1;
 if(target!==-1){section='days';dayIndex=target;}
 history.replaceState(null,'',chosen?'/admin?trip='+encodeURIComponent(chosen):'/admin');
 render();
 if(target!==-1)revealEditor(stopId);
 else if(stopId)notify('这条安排已移除或发生变化，请在每日行程中查找。',true);
}
createAccountUI({button:document.querySelector('#account-settings'),getSession:()=>session,onChanged:user=>{session={...session,displayName:user.displayName};notify('显示名称已保存。');}});
try{session=await requireSession();const params=new URLSearchParams(location.search);await load(params.get('trip'),false,params.get('stop'));}catch(e){notify(e.message,true);editor.innerHTML='<section class="panel"><p>无法打开指定旅行的编辑页面。<a href="/admin">选择我的旅行</a> · <a href="/">返回前台</a></p></section>';saveButton.disabled=true;}
