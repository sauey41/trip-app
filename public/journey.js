import {readable} from './reading.js';
import {esc,showsResource} from './shared.js';

// Photographs illustrate a landmark where possible, otherwise the city or activity.
const places = [
 [/浦东.*机场|浦東.*空港/,'pvg'],[/成田.*(空港|机场)/,'narita'],[/羽田.*(空港|机场)/,'haneda'],
 [/旭川.*(机场|空港)/,'akj'],[/关西.*机场|関西.*空港/,'kix'],
 [/白须瀑布|白金温泉|白ひげ/,'falls'],[/青い池|青池/,'blue'],[/旭岳.*(缆车|ロープウェイ)/,'ropeway'],
 [/旭岳/,'asahi'],[/美瑛[駅站]/,'bieista'],[/美瑛/,'biei'],[/富良野|精灵露台|ニングルテラス/,'furano'],
 [/洞[爺爷]湖/,'toya'],[/熊牧场|クマ牧場/,'bear'],[/滝本館|登[别別]|地狱谷/,'spa'],
 [/金森|红砖仓库/,'brick'],[/五[稜棱]郭/,'tower'],[/热带植物园|熱帯植物園/,'monkey'],
 [/幸运小丑|ラッキーピエロ/,'burger'],[/啤酒博物馆|ビール博物館/,'beer'],[/白色恋人|白い恋人/,'chocolate'],
 [/狸小路/,'tanuki'],[/薄野|すすきの/,'night'],[/南小樽[駅站]/,'otaruSta'],[/小樽運河|小樽运河/,'otaru'],
 [/大丸札幌|札幌[駅站]/,'sapporosta'],[/汤咖喱|スープカレー/,'curry'],[/大黑屋|成吉思汗/,'meat'],
 [/咖啡|Coffee|CAFE/i,'coffee'],[/拉面|ラーメン/,'food'],[/寿司/,'sushi'],
 [/兵库县立美术馆/,'museum'],[/心斋桥|心斎橋/,'shinsaibashi'],[/梅田|Umeda/i,'umeda'],[/难波|Namba/i,'namba']
];
const regions = [
 [/札幌|sapporo/i,'sapporo'],[/函[館馆]|hakodate/i,'sea'],[/小樽|otaru/i,'otaru'],
 [/旭川|asahikawa/i,'asahikawa'],[/东京|東京|羽田|tokyo/i,'tokyo'],[/大阪|osaka/i,'osaka'],
 [/神[户戸]|kobe/i,'kobe'],[/上海|shanghai/i,'shanghai'],[/北海道|hokkaido/i,'furano'],[/富士山/,'japan']
];
const match=(list,text)=>list.find(([pattern])=>pattern.test(text))?.[1];
export function illustration(stop,city=''){
 const subject=stop.title||stop.name||'';
 if(/(?:美瑛|孤独|孤獨).*圣诞树|クリスマスツリー/.test(subject))return 'bieitree';
 if(/^白金温泉/.test(subject))return 'shiroganetown';
 if(stop.kind==='flight'&&!/抵达|到达/.test(stop.title)||/飞行/.test(stop.transport))return 'plane';
 if(/天狗山|雪鞋|孤独圣诞树/.test(stop.title))return 'mountain';
 if(/東京自由|东京自由|堺町通/.test(stop.title))return 'street';
 const text=stop.title||stop.name||'';
 if(/浦[东東].*(?:机场|空港).*?(?:T\s*2\b|2号航站楼|第二航站楼)/i.test(stop.location||text))return 'pvgTerminal';
 return match(places,stop.location)||match(places,text)||match(regions,stop.location)||
  match(regions,text.split('→').at(-1))||({shopping:'shopping',food:'food'})[stop.kind]||
  (stop.name?'shopping':match(regions,city.split('→').at(-1)))||({transport:'drive',hotel:'hotel',museum:'museum',event:'garden'})[stop.kind]||'walk';
}

export const endpoint=stop=>(stop?.location||stop?.title||'').trim();
export function estimatedPairs(stops){
 const pairs=[];
 for(let i=1;i<stops.length;i++){
  const previous=stops[i-1],stop=stops[i];
  if(legInfo(previous,stop).duration!=='用时待定'||endpoint(previous)===endpoint(stop)||stop.kind==='flight')continue;
  pairs.push({from:endpoint(previous),to:endpoint(stop),transport:stop.transport||'',stopId:stop.id});
 }
 return pairs;
}

const locationOf=s=>s?.location?.trim().split(/[｜|]/)[0]||'';
const same=(a,b)=>!!locationOf(a)&&locationOf(a)===locationOf(b);
export function travelMode(text){
 const alternatives=/(步行|打车|自驾|骑行)\s*(?:或|或者)\s*(步行|打车|自驾|骑行)/.exec(text);
 if(alternatives)return alternatives[1]+'或'+alternatives[2];
 // A ropeway station in the driving instructions is a destination, not a mode.
 if(/缆车/.test(text)){
  const approach=/自驾|开车|驾车|步行|徒步/.exec(text);
  const ride=/(?:搭乘|乘坐|乘|坐|搭)[^，。；;\n]{0,12}缆车|缆车(?:上行|下行|往返|约)/.exec(text);
  if(approach&&(!ride||approach.index<ride.index))
   return /步行|徒步/.test(approach[0])?'步行':'自驾';
 }
 const modes=[['飞机',/飞行|航班|乘机/],['缆车',/缆车/],['自驾',/自驾|开车|驾车/],['打车',/打车|出租车|出租/],
  ['巴士',/公交|巴士|大巴|接驳/],['地铁',/地铁/],['列车',/电车|JR|新干线|铁路|京急|特急|列车/i],['步行',/步行|徒步/],['乘船',/乘船|轮渡/]];
 return modes.find(([,pattern])=>pattern.test(text))?.[0]||'';
}
const durationPattern=/(\d+(?:\.\d+)?(?:\s*[-~～—–至到]\s*\d+(?:\.\d+)?)?\s*(?:个?小时(?:\s*\d+\s*分(?:钟)?)?|分钟|分(?![店支])))/g;
export function durationFrom(text){
 const durations=[...text.matchAll(durationPattern)];
 if(durations.length!==1)return '';
 const part=durations[0],before=text.slice(0,part.index);
 if(/(?:营业|等候|排队|停留|用餐|提前|预留|每隔|每)\D{0,6}$/.test(before))return '';
 if(/步行[^，。]*$/.test(before)&&/线|铁路|地铁|巴士|乘车|自驾|JR/.test(before))return '';
 return part[0].replace(/\s+/g,'').replace(/分$/,'分钟');
}

export function coords(stop){
 const value=locationOf(stop);
 const pair=/^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/.exec(value)||
  /!3d(-?\d+\.?\d*)!4d(-?\d+\.?\d*)/.exec(stop?.mapLink||'');
 if(pair&&Math.abs(+pair[1])<=90&&Math.abs(+pair[2])<=180)return [+pair[1],+pair[2]];
 const known=[
  [/上海浦东国际机场/,[31.145,121.7933]],[/成田空港/,[35.7649,140.38845]],[/羽田空港/,[35.5533,139.7811]],
  [/旭川空港/,[43.6708,142.4475]],[/美瑛駅|美瑛站/,[43.59105,142.46178]],
  [/白金観光センター/,[43.4747,142.6392]],[/白金青い池/,[43.4936,142.614]],
  [/登別地獄谷/,[42.4975,141.1487]],[/のぼりべつクマ牧場/,[42.4902,141.1593]],
  [/金森赤レンガ倉庫/,[41.7661,140.7175]],[/サッポロビール博物館/,[43.0717,141.3689]],
  [/^(?:JR\s*)?札幌駅$/,[43.0686,141.3508]],[/南小樽駅/,[43.1871,141.0077]],
  [/^小樽運河$/,[43.2,141]],[/白い恋人パーク/,[43.0886,141.2717]]
 ];
 return known.find(([pattern])=>pattern.test(value))?.[1];
}
function approximate(a,b,mode){
 const from=coords(a),to=coords(b);
 if(!from||!to||/飞机|缆车|乘船|列车|地铁|巴士/.test(mode))return '';
 const distance=111*Math.hypot(from[0]-to[0],(from[1]-to[1])*Math.cos((from[0]+to[0])*Math.PI/360));
 if(distance<0.1||distance>80)return '';
 const walk=mode==='步行';
 if(!['步行','自驾','打车'].includes(mode)||walk&&distance>6)return '';
 const minutes=Math.ceil(distance*1.35*60/(walk?4:distance>15?40:24)/5)*5;
 return '粗估 '+minutes+' 分钟';
}
// Published single-leg times apply only when both endpoints match.
function publishedLeg(from,to,mode){
 if(mode==='步行'&&/白金観光センター|白金观光中心/.test(from)&&/ブルーリバー橋|蓝河桥|白ひげの滝/.test(to))return {time:'约 2–3 分钟',note:'白金观光中心到蓝河桥，冬季视积雪留出余量。',source:'https://www.biei-shiroganeonsen.com/bluemap.html'};
 if(mode==='步行'&&/南小樽[駅站]/.test(from)&&/堺町通/.test(to)){
  return {time:'约 7 分钟',note:'从南小樽站步行到堺町通旅游服务中心。',source:'https://otaru.gr.jp/shop/sakaimachidori-touristinformationcenter'};
 }
 if(mode==='缆车'&&/のぼりべつクマ牧場.*乗り場/.test(from)&&to==='のぼりべつクマ牧場'){
  return {time:'单程约 7 分钟',note:'登别熊牧场缆车，强风减速时单程可能需要约 10 分钟。',source:'https://bearpark.jp/information/'};
 }
}
export function legInfo(previous,stop){
 const related=stop.timing?.routes;
 const chosenRoute=related?.find(row=>row.fromStopId===previous?.id);
 const text=chosenRoute?.transport||stop.transport||'';
 const mode=stop.kind==='flight'?'飞机':travelMode(text)||(/上行缆车|下行缆车/.test(stop.title)?'缆车':'');
 const duration=durationFrom(text);
 const onsite=same(previous,stop)&&!mode&&!duration;
 if(onsite)return {mode:'同一地点',duration:'',url:''};
 const saved=stop.travelEstimate;
 const usable=saved&&saved.from===endpoint(previous)&&saved.to===endpoint(stop)&&saved.transport===text;
 const estimated=usable&&!duration;
 const displayMode=estimated?saved.mode:mode;
 const from=previous?.departureLocation||locationOf(previous),to=locationOf(stop);
 let url='';
 if((!related||chosenRoute)&&from&&to&&from!==to&&!stop.noAutoNavigation&&!/飞机|缆车|乘船/.test(displayMode)&&!/[待定／→]/.test(from+to)){
  const params=new URLSearchParams({api:'1',origin:from,destination:to});
  const method=({步行:'walking',自驾:'driving',打车:'driving',巴士:'transit',列车:'transit',地铁:'transit'})[displayMode];
  if(method)params.set('travelmode',method);
  url='https://www.google.com/maps/dir/?'+params;
 }
 const reference=duration?null:publishedLeg(from,to,mode);
 let timing=approximate(previous,stop,mode)||'用时待定';
 // Only a dedicated transfer can use its scheduled window. Visits and flights have separate clocks.
 if(!duration&&mode&&mode!=='飞机'&&stop.time&&stop.endTime&&
   (/^[^→（）()，、]+→[^→（）()，、]+$/.test(stop.title)||/^前往[^，。；、]+[站港]。?$/.test(stop.description))&&
   !/购物|休息|游览|参观|用餐|值机|取车|还车|退房|入住|乘机|飞行/.test(stop.title+stop.description+text)){
  const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
  const planned=minutes(stop.endTime)-minutes(stop.time);
  if(planned>0)timing='计划 '+planned+' 分钟';
 }
 if(estimated)timing='AI 估算 '+saved.minutes+' 分钟';
 if(reference)timing=reference.time;
 if(duration)timing=(/往返约/.test(text)?'往返约 ':'约 ')+duration;
 return {mode:displayMode||'前往下一站',duration:related&&!chosenRoute?'随上午方案':timing,url,reference};
}
const travelPaths={
 飞机:'M22 2 15 22 11 13 2 9 22 2ZM11 13 22 2',
 步行:'M13 4a1.5 1.5 0 1 1 3 0 1.5 1.5 0 1 1-3 0ZM6 12l2-4 5-1 3 5 4 1M13 7l-2 7 4 3v5M11 14l-2 4-5 3',
 自驾:'M3 17V11l3-6h12l3 6v6H3Zm0-6h18M6 17v3m12-3v3M6 14h2m8 0h2',
 列车:'M5 15V6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3ZM5 11h14M8 15h1m6 0h1M8 18l-3 4m11-4 3 4',
 通用:'M5 5h12a4 4 0 1 1 0 8H7a3 3 0 0 0 0 6h12M15 16l4 3-4 3'
};
export function legRow(previous,stop,{editable=false,first=false}={}){
 if(!previous&&!stop.transport)return '';
 const {mode,duration,url,reference}=legInfo(previous,stop);
 const flight=mode==='飞机'?(stop.transport||'').match(/\b[A-Z]{2}\s?\d{2,4}\b/)?.[0]:'';
 const path=travelPaths[mode]||travelPaths[({地铁:'列车',打车:'自驾',巴士:'列车'})[mode]]||travelPaths.通用;
 const action=url&&showsResource(stop,'map')?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">查路线 ↗</a>':'';
 const manual=duration==='用时待定'&&editable?'<button type="button" data-edit-leg="'+esc(stop.id)+'">补充用时</button>':esc(duration);
 const label=esc(duration==='用时待定'?'时长待估':duration);
 const source=reference?'<p>'+esc(reference.note)+' <a href="'+esc(reference.source)+'" target="_blank" rel="noopener noreferrer">查看来源 ↗</a></p>':'';
 const extra=(stop.transport||duration==='用时待定'&&editable)?'<details><summary>路线详情</summary><p>'+readable(stop.transport)+'</p>'+source+(duration==='用时待定'&&editable?manual:'')+'</details>':'';
 return '<div class="journey-leg'+(first?' first-leg':'')+'"><div class="leg-info"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+path+'"/></svg><span>'+esc(flight||mode)+'</span><strong>'+label+'</strong>'+action+'</div>'+extra+'</div>';
}
