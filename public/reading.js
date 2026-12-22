import {esc,safeUrl} from './shared.js';
import {placeFromLink} from './place-links.js';

const terms=/(?:[A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+)|(?:「[^「」\n]{2,28}」)|(?:[A-Z0-9]{2}\s?\d{2,4}(?:\s*[／/]\s*(?:[A-Z]{3,}\s+)?[A-Z0-9]{2}\s?\d{2,4})+)|(?:[A-Za-z][A-Za-z0-9'’-]*(?:[ \t]+[A-Za-z][A-Za-z0-9'’-]*)*)|(?:\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b)|(?:\d{1,2}\s*月\s*\d{1,2}\s*[日号])|(?:\d{1,2}:\d{2}(?:[–—-]\d{1,2}:\d{2})?)|(?:\d{5,})/g;
export function readable(value){
 const text=String(value||'');
 let result='',offset=0;
 for(const m of text.matchAll(terms)){
  result+=esc(text.slice(offset,m.index))+'<mark class="reading-key">'+esc(m[0])+'</mark>';
  offset=m.index+m[0].length;
 }
 return result+esc(text.slice(offset));
}
const sources=[
 ['asahikawa-hitsujiya','羊肉家餐厅'],['daikoku-jgs','大黑屋旭川店'],['times.jp','停车场资料'],['rakuten','酒店资料'],
 ['asahidake-vc','旭岳游客中心'],['asahidake.hokkaido','旭岳缆车'],['shikisainooka','四季彩之丘'],['drivetraffic','道路通行信息'],
 ['2525r','租车门店'],['santouka','山头火拉面'],['biei-hokkaido','美瑛观光资料'],['laketoya','洞爷湖餐饮'],['takimotokan','第一泷本馆交通'],['bearpark','登别熊牧场'],['noboribetsu-spa','登别温泉街购物'],
 ['rokkatei','六花亭函馆门店'],['sushi-hanamaru','根室花丸门店'],['hakodate-kanemori','金森仓库交通'],['ropeway/price','函馆山缆车票价'],['334.co.jp','函馆山缆车'],['hoshinoresorts','星野酒店交通'],['tokura','幸运小丑户仓店'],['togeshita','幸运小丑峠下店'],
 ['pokemoncenter','札幌宝可梦中心'],['sapporofactory','札幌工厂商店'],['shugakuso','秀岳荘北大店'],['hotelemion','札幌酒店交通'],['hokudaimaeten','SAMA 北大前店'],['odoriten','SAMA 大通店'],['suwajinja.com/御朱印','御朱印受理'],['suwajinja.com/授与品','神社御守'],['suwajinja','诹访神社'],['jrhokkaido','北海道铁路'],['pokemon-manhole','宝可梦井盖'],['suginome','炉端烧餐厅'],['ishiya','石屋甜品店'],['ana.co.jp','全日空转机说明']
];
export function linkName(value,map,place=''){
 const href=safeUrl(value);
 if(!href)return '';
 const u=new URL(href);
 if(map)return (placeFromLink(href)?.location||place||'地点').replace(/\s*日本$/,'').trim()||'地点';
 let key=u.hostname+u.pathname;
 try{key=decodeURIComponent(key);}catch{}
 if(u.hostname==='tabelog.com')return (place.split('（')[0]||'餐厅')+'餐饮资料';
 return sources.find(([k])=>key.includes(k))?.[1]||u.hostname.replace(/^www\./,'');
}
