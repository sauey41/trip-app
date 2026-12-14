import {coords} from './journey.js';
import {activeStops} from './branches.js';

// Approximate area centres for the overview only. Never use these for directions or timing.
const areas=[
 [/浦[東东]|PVG/i,'上海浦东',31.145,121.793], [/成田|NRT/,'成田',35.765,140.388],
 [/羽田|HND/,'羽田',35.553,139.781], [/旭川(?:机场|空港)/,'旭川机场',43.67,142.447],
 [/旭岳|大雪山/,'旭岳',43.66,142.8],[/青い池|青池/,'青池',43.494,142.614],
 [/白金温泉|白金観光|白须瀑布/,'白金温泉',43.475,142.639],
 [/美瑛/,'美瑛',43.59,142.46],[/富良野|精灵露台|ニングルテラス/,'富良野',43.32,142.36],
 [/旭川|asahikawa/i,'旭川',43.77,142.36],[/洞[爷爺]湖/,'洞爷湖',42.56,140.82],
 [/登[别別]|滝本館|クマ牧場/,'登别',42.49,141.14],[/函[館馆]|金森|五[稜棱]郭|hakodate/i,'函馆',41.77,140.73],
 [/天狗山/,'天狗山',43.18,140.97],[/小樽|otaru/i,'小樽',43.197,140.995],
 [/札幌|狸小路|薄野|白色恋人|サッポロ|sapporo/i,'札幌',43.062,141.354],
 [/大阪|osaka|梅田|心斋桥|难波/i,'大阪',34.69,135.5],[/神[户戸]|kobe/i,'神户',34.69,135.2],
 [/^(?!.*東京都).*京都|kyoto/i,'京都',35.01,135.77],[/上海|shanghai/i,'上海',31.23,121.47],
 [/東京|东京|tokyo/i,'东京',35.68,139.69],[/北京|beijing/i,'北京',39.9,116.4]
];
function area(text){
 const entry=areas.find(([pattern])=>pattern.test(text));
 return entry?{name:entry[1],lat:entry[2],lon:entry[3]}:null;
}
const cityParts=day=>(day.city||'').split(/→|⇒|->|至|[／/]/).map(part=>part.split(/[（(]/)[0].trim()).filter(Boolean);
export function weatherCity(day){
 const city=cityParts(day).at(-1)||'';
 const known=area(city);
 if(known)return known;
 // Never send free-form stop titles, addresses or booking data for geocoding.
 return /^[\p{L} .'-]{2,32}$/u.test(city)&&!/待定|旅[行馆]|酒店|机场|自由活动|未定|路|街|号|附近|住所/.test(city)?{name:city}:null;
}
export function routePoints(day){
 const stops=activeStops(day),points=[];
 const add=p=>{
  const last=points.at(-1);
  if(!last||Math.hypot(last.lat-p.lat,last.lon-p.lon)>.002)points.push(p);
 };
 const parts=cityParts(day),start=parts.length>1?area(parts[0]):null;
 for(const [index,stop] of stops.entries()){
  const title=stop.title.split('→').at(-1).split(/[（(]/)[0].trim();
  const coord=coords(stop),region=area(stop.location||'')||area(title);
  if(!coord&&!region)continue;
  const point=coord?{lat:coord[0],lon:coord[1],name:region?.name||title}:region;
  if(!index&&start&&Math.hypot(start.lat-point.lat,start.lon-point.lon)>.28&&
     (stop.title.includes('→')||/退房|出发/.test(stop.title)))add(start);
  add({...point,flight:stop.kind==='flight'});
 }
 // Without reliable coordinates, keep the actual order instead of inventing a geography.
 if(points.length<2&&stops.length>1&&new Set(stops.map(s=>s.location||s.title)).size>1)
  return stops.map(s=>({name:s.title.split('（')[0]}));
 return points.length?points:stops.map(s=>({name:s.title}));
}
