import {coords} from './journey.js';
import {placeFromLink} from './place-links.js';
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
// Landmark reference points apply only to this drawing, not to saved places.
const landmarks=[
 [/京急\s*EXイン\s*羽田$|羽田京急EX INN/i,'羽田京急酒店','羽田',35.5504,139.7523],
 [/羽田(?:空港|机场)\s*(?:第2ターミナル|T2)/i,'羽田 T2','羽田',35.5505,139.7883],
 [/ホテルメイツ旭川|hotel mates asahikawa/i,'Mates 酒店','旭川',43.76357,142.36236],
 [/旭川.*(?:大黒屋|大黑屋).*五丁目|大[黒黑]屋.*旭川五丁目/,'大黑屋','旭川',43.76944,142.35728],
 [/イオンモール旭川駅前|AEON MALL 旭川駅前/i,'永旺站前店','旭川',43.76394,142.35734]
];
function landmark(stop){
 const text=(stop.location||'').split(/[｜|]/)[0].trim();
 const hit=landmarks.find(([re])=>re.test(text)||re.test(stop.title));
 if(hit)return {name:hit[1],city:hit[2],lat:hit[3],lon:hit[4]};
}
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
// Don't treat a city centre or a map's viewport (@lat,lon) as a destination.
export function stationPoint(stop){
 const value=(stop.location||'').split(/[｜|]/)[0].trim();
 const pair=/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/;
 const exact=pair.exec(value)||/!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(stop.mapLink||'')||
  (stop.mapLink&&pair.exec(placeFromLink(stop.mapLink)?.location||''));
 const region=area(value)||area(stop.title.split('→').at(-1));
 if(exact&&Math.abs(+exact[1])<=90&&Math.abs(+exact[2])<=180)
  return {lat:+exact[1],lon:+exact[2],city:region?.name,precision:'pin'};
 const poi=landmark(stop),known=coords(stop);
 if(poi)return {...poi,precision:'landmark'};
 if(known)return {lat:known[0],lon:known[1],city:region?.name,precision:'landmark'};
 return region?{...region,precision:'area'}:null;
}
export function routePoints(day){
 const stops=activeStops(day),points=[];
 const add=p=>{
  const last=points.at(-1);
  if(!last||distanceKm(last,p)>(last.name===p.name&&!p.explicit&&!last.explicit?0.12:0.015))points.push(p);
  else if(p.next)last.next=true;
 };
 const next=stops.find(s=>(s.progress??(s.status==='done'?'completed':'upcoming'))==='upcoming');
 const parts=cityParts(day),start=parts.length>1?area(parts[0]):null;
 for(const [index,stop] of stops.entries()){
  const title=stop.title.split('→').at(-1).split(/[（(]/)[0].trim();
  const ref=stationPoint(stop);
  if(!ref)continue;
  const name=ref.name||(ref.precision==='landmark'&&ref.city&&/空港|机场|美瑛駅|成田/.test(stop.location)?ref.city:title);
  const point={...ref,name,explicit:ref.precision==='pin'};
  if(!index&&start&&Math.hypot(start.lat-point.lat,start.lon-point.lon)>.28&&
     (stop.title.includes('→')||/退房|出发/.test(stop.title)))add(start);
  add({...point,next:stop===next,flight:stop.kind==='flight'||/飞行|乘机|航班/.test(stop.transport||'')});
 }
 // Without reliable coordinates, keep the actual order instead of inventing a geography.
 if(points.length<2&&stops.length>1&&new Set(stops.map(s=>s.location||s.title)).size>1)
  return stops.map(s=>({name:s.title.split('（')[0],next:s===next}));
 return points.length?points:stops.map(s=>({name:s.title,next:s===next}));
}

function distanceKm(a,b){
 return 111.2*Math.hypot(a.lat-b.lat,(a.lon-b.lon)*Math.cos((a.lat+b.lat)*Math.PI/360));
}

// Split only along the route: a return to the same town may be a separate outing.
export function routeViews(points){
 const views=[{name:'全程',points}];
 if(points.length<3||!Number.isFinite(points[0].lat))return views;
 const distances=points.slice(1).map((p,i)=>distanceKm(points[i],p));
 const longest=Math.max(...distances);
 if(longest<3)return views;
 function split(lo,hi,depth){
  if(hi-lo<2||depth>2||views.length>=8)return;
  const gap=Math.max(...distances.slice(lo,hi-1));
  if(depth===2&&(gap>3||hi-lo<3))return;
  if(depth){
   const section=points.slice(lo,hi);
   const cities=section.map(p=>p.city||p.name.replace(/机场$/,'')||p.name);
   const common=cities.find(city=>cities.filter(c=>c===city).length>cities.length/2);
   const short=value=>Array.from(value).slice(0,5).join('');
   const name=common?short(common)+(points[hi]?.flight?'段':gap<5?'市区':'周边'):short(cities[0])+' → '+short(cities.at(-1));
   const count=views.filter(v=>v.name.startsWith(name)).length;
   if(depth===2&&count)return;
   views.push({name:count?name+' '+(count+1):name,points:section});
  }
  if(gap<3||depth===2)return;
  let start=lo;
  for(let i=lo+1;i<hi;i++){
   if(!points[i].flight&&distances[i-1]<Math.min(100,gap*.32))continue;
   split(start,i,depth+1);start=i;
  }
  if(start!==lo)split(start,hi,depth+1);
 }
 split(0,points.length,0);
 return views;
}
