import {esc} from './shared.js';

export const example=`【旅行交接稿 v1】
旅行名称：北海道冬日同行（示例）
出发地：上海
目的地：北海道
出行人数：4 人
旅行开始：2027-01-16
旅行结束：2027-01-17

【行程正文】
【日期｜2027-01-16｜旭川】
当日主题：抵达与市区散步
当日说明：上午取车，按天气决定下午去哪儿。

09:00–10:00｜旭川机场（取车）
导航点：旭川空港
摘要：领取行李，办理租车手续。
提醒：提车前拍下车身和油表。
准备事项：
- [ ] 带好驾驶所需证件
- [ ] 核对租车柜台位置

【分支｜上午去哪里】
选择时间：10:00
选择前确认：
- [ ] 查看天气和路况
汇合说明：13:00 在旭川站集合。
【方案｜Plan A｜户外散步】
适用条件：天气晴朗，按时出发。
10:00–12:00｜常磐公园（散步）
导航点：常磐公園 旭川
路线：从机场自驾前往，预计 35 分钟。
摘要：沿湖散步、拍照。
【扩展｜拍摄建议】
沿湖寻找能拍到树影的角度。
【方案｜Plan B｜室内休息】
适用条件：下雪或取车较晚。
10:00–12:00｜旭川站（休息）
导航点：旭川駅
路线：从机场自驾前往，预计 30 分钟。
摘要：在车站附近喝咖啡。
【结束分支】

【共同主线】
13:00–14:30｜旭川站前商圈
导航点：イオンモール旭川駅前
路线：从集合点步行约 5 分钟。
逛店顺序：
- 站前超市：采购饮用水
- 【补货】药妆店：缺少暖宝宝时再去
- 【可选】书店：挑选明信片
提醒：14:30 回停车场。

15:00–15:30｜Hotel Mates Asahikawa（入住）
导航点：ホテルメイツ旭川
路线：从商场自驾约 10 分钟。
摘要：办理入住并寄放行李。
提醒：先向前台确认停车地点。

【日期｜2027-01-17｜札幌】
当日主题：札幌散步
10:30–11:30｜札幌站（集合）
导航点：43.0686,141.3508
地图链接：https://www.google.com/maps/search/?api=1&query=43.0686%2C141.3508
路线：从旭川乘列车前往，车次待确认。
摘要：集合后寄存行李。
参考链接：https://www.jrhokkaido.co.jp/

【可选分支｜午餐前加一站】
选择时间：11:30
【方案｜去｜买伴手礼】
适用条件：时间充足。
11:30–12:00｜札幌站商场（买伴手礼）
导航点：大丸札幌店
路线：从车站步行约 5 分钟。
摘要：购买伴手礼。
【方案｜跳过｜直接去午餐】
适用条件：列车晚点。
【结束分支】
【共同主线】
12:30–13:30｜札幌站附近（午餐）
摘要：一起吃午餐。
【行程正文结束】

【私人资料】
票券｜酒店｜2027-01-16｜15:00｜旭川住宿示例｜待确认｜2027-01-17
预订｜餐厅｜2027-01-17｜12:30｜札幌午餐示例｜待确认

【回顾与参考附录】
本文件仅演示格式，地点和时间请替换成自己的实际安排。此处内容不会导入行程。`;
export const snippet=`09:00–10:00｜札幌站（寄存行李）
导航点：札幌駅
路线：从酒店步行约 10 分钟。
摘要：找到储物柜后寄存行李。
提醒：记下储物柜编号。
准备事项：
- [ ] 带好零钱
【扩展｜备选寄存点】
如果储物柜已满，向车站服务台咨询。

10:15–11:30｜大通公园（散步）
导航点：大通公園 札幌
路线：从札幌站步行约 15 分钟。
摘要：沿公园散步拍照。`;
export const instructions=`请把我已确认的旅行内容按下面的「旅行交接稿 v1」格式输出为一份可下载的 UTF-8 TXT 或 Word 文档。聊天里只给文件和一句概要。不要把示例当成我的真实行程，不要自行添加行程、坐标、车次、营业时间或订单。缺少年份、日期或目的地请先问我。不要输出代码围栏、表格、搜索卡片或图片占位符。

每一天只有一个日期标题，用当地时间，按时间顺序写。每站独立一行「HH:MM–HH:MM｜地点（任务）」；可只写开始时间，完全未知写「待定｜地点」。路线只写从上一站到这里的移动方式与耗时，摘要只写到达后做什么，提醒分行，需打钩的事项写在准备事项下。导航点优先填写原文明确提供的地点名或纬度,经度；Google 地图链接和一般参考链接分开写。逛店顺序代替摘要，每店单独一行。折叠内容使用【扩展｜自定标题】。

互斥安排用【分支｜分支名】，可跳过的安排用【可选分支｜分支名】并包含一个没有节点的跳过方案。每个分支写 2 到 6 个方案，条件写在各自的时间节点前，不预选，不嵌套，不跨天；共同内容只写一次。每个分支以【结束分支】结束，接下来写【共同主线】。

只把明确的预订和票券放到【私人资料】，每行按「分类｜类型｜日期｜时间或待定｜名称｜状态」排列。预订类型为餐厅、参观、服务、其他，票券类型为机票、车票、酒店、门票。状态只用待确认、已确认、已取消，可在最后加一列结束日期。不写身份证件、订单号、房号或个人联系方式。没有的字段和模块省略。复盘笔记放在最后的【回顾与参考附录】。`;
const prompt=instructions+'\n\n以下为格式示例，生成文件请从第一行【旅行交接稿 v1】开始。\n\n'+example;
export const hasHeader=text=>/【旅行交接稿\s+v1】/i.test(text);
export function localSource(text,date,city){
 if(hasHeader(text)||!date)return text;
 const titles=[...text.matchAll(/^\s*(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/gm)];
 for(const [,year,month,day] of titles){
  if([year||date.slice(0,4),month.padStart(2,'0'),day.padStart(2,'0')].join('-')!==date)
   throw new Error('原文日期与所选日期不一致，请核对后再预览。');
 }
 const body=text.trim().startsWith('【日期')?text.trim():'【日期｜'+date+'｜'+city+'】\n'+text.trim();
 return '【旅行交接稿 v1】\n旅行名称：单日更新\n目的地：'+city+'\n【行程正文】\n'+body+'\n【行程正文结束】';
}

export function importGuide(partial,canUseAI){
 const text=partial?snippet:example;
 return `<section class="guide-box"><h3>${partial?'只整理选中的日期':'从文字到行程'}</h3>
 <p>${partial?'先选日期和时段，再粘贴这一段的时间节点。示例不含日期，使用上方选择的日期。':'可以把生成指令复制给 ChatGPT，让它按格式生成文档。也可以下载示例，直接改写成你的行程。'}</p>
 <div class="toolbar"><button data-guide="copy">复制${partial?'时段示例':'模板'}</button><button data-guide="download">下载 TXT</button>
 ${partial?'':'<button data-guide="prompt">复制 AI 生成指令</button>'}</div>
 <details class="ai-format" data-id="guide-${partial}"><summary>查看示例和字段说明</summary>
 <p>路线写怎么去，摘要写到了做什么，提醒用于高亮。逛店顺序替代摘要。准备事项按行勾选，扩展可折叠。地图链接请填 Google 地图网址，有坐标时可填「纬度,经度」。</p>
 <pre>${esc(text)}</pre>${partial?'':'<p>'+esc(instructions).replaceAll('\n','<br>')+'</p>'}</details>
 <p>「按模板预览」由本站解析，不调用模型。${canUseAI?'普通散文可用 MiMo 分类，原文会发给模型，请先移除敏感资料。':'当前账号可使用模板导入。'} 核对预览后再写入。</p>
 <span role="status"></span></section>`;
}
export async function guideAction(button,partial){
 const kind=button.dataset.guide,box=button.closest('.guide-box'),status=box.querySelector('[role=status]');
 const value=kind==='prompt'?prompt:partial?snippet:example;
 function download(){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([value],{type:'text/plain;charset=utf-8'}));
  a.download='贝克旅行-'+(kind==='prompt'?'AI生成指令':partial?'时段示例':'行程模板')+'.txt';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 if(kind==='download'){download();return;}
 try{await navigator.clipboard.writeText(value);status.textContent=kind==='prompt'?'已复制生成指令及完整格式示例。':'已复制，可粘贴到原文框中修改。';}
 catch{download();status.textContent='浏览器未允许复制，已改为下载文本。';}
}

export function previewDetails(trip){
 const lines=[];
 for(const d of trip.days){
  const groups=d.routeGroups||[];
  for(const s of d.stops){
   const option=groups.flatMap(g=>g.options).find(o=>o.stopIds.includes(s.id));
   const fields=[['导航点',s.location],['地图链接',s.mapLink],['路线',s.transport],['摘要',s.description],['提醒',s.tips],
    ['准备事项',s.preparations?.map(x=>x.title).join('、')],['逛店顺序',s.shops?.map(x=>x.name).join(' → ')],
    ...((s.extensions||[]).map(x=>[x.title,x.body])),['参考链接',s.url]];
   lines.push(`<details><summary>${esc([d.date,s.time||'待定',s.title,option?.title].filter(Boolean).join(' · '))}</summary>
    ${fields.filter(([,v])=>v).map(([k,v])=>`<p><strong>${esc(k)}</strong> ${esc(v)}</p>`).join('')||'<p>仅时间和标题</p>'}</details>`);
  }
 }
 const records=[...trip.bookings.map(b=>['预订',b]),...trip.tickets.map(b=>['票券',b])];
 return `<details class="check-import"><summary>逐站核对 · ${lines.length} 站</summary>${lines.join('')}</details>
 ${records.length?`<div class="preview-days"><strong>新增个人资料默认仅自己可见</strong>
 ${records.map(([k,r])=>`<p>${esc([k,r.date,r.time,r.title,({pending:'待确认',confirmed:'已确认',cancelled:'已取消'})[r.status]].filter(Boolean).join(' · '))}</p>`).join('')}</div>`:''}`;
}


import {activeStops} from './branches.js';
import {googlePlaceLink} from './place-links.js';

export function inspectTrip(trip){
 const items=[],dates=new Set();
 for(const [dayIndex,day] of trip.days.entries()){
  const add=(reason,target)=>items.push({dayIndex,id:target?.id||'',title:target?.title||day.city||'日期待定',reason});
  if(!day.date)add('未填写日期');
  else{
   if(dates.has(day.date))add('日期重复，局部更新前请合并或改期');
   if(trip.startDate&&day.date<trip.startDate||trip.endDate&&day.date>trip.endDate)add('日期在旅行范围外');
   dates.add(day.date);
  }
  if(!day.stops.length)add('当天还没有安排');
  for(const group of day.routeGroups||[])if(!group.selectedOptionId)add('出发前选择方案',group);
  for(const s of day.stops){
   if(!s.time)add('开始时间待定',s);
   if(s.time&&s.endTime&&s.endTime<s.time)add('核对是否跨日或跨时区',s);
   if(s.mapLink&&!googlePlaceLink(s.mapLink))add('地图链接格式有误',s);
   if(!s.location&&!s.mapLink&&s.kind!=='flight')add('未填写导航点',s);
  }
  const schedule=activeStops(day).filter(s=>s.time).sort((a,b)=>a.time.localeCompare(b.time));
  let latest;
  for(const s of schedule){
   if(latest&&s.time<latest.endTime)add('与「'+latest.title+'」时间重叠',s);
   if(s.endTime&&(!latest||s.endTime>latest.endTime))latest=s;
  }
 }
 return items;
}
export function inspectionPanel(trip){
 const checks=inspectTrip(trip);
 if(!trip.days.length)return '';
 return `<details class="panel trip-checks" data-id="trip-checks"><summary>行程检查 · ${checks.length?'有 '+checks.length+' 项可核对':'暂未发现异常'}</summary>
 <p class="helper">按当前采用的方案检查时间重叠。提示仅供核对，不影响保存。</p>
 ${checks.map(c=>`<button type="button" data-check-day="${c.dayIndex}" data-target="${esc(c.id)}"><strong>第 ${c.dayIndex+1} 天 · ${esc(c.title)}</strong><span>${esc(c.reason)} ›</span></button>`).join('')}</details>`;
}
