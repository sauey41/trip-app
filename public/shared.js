export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const showsResource=(stop,resource)=>!stop?.hiddenResources?.includes(resource);
export const labels={walk:'漫步',transport:'交通',flight:'航班',hotel:'酒店',admission:'门票',food:'餐饮',visit:'参观',service:'服务',shopping:'购物',event:'活动',museum:'展馆',other:'其他',choice:'择一方案',optionalRoute:'可选加站',standard:'普通行程',area:'区域游逛',planned:'计划',confirmed:'已确认',optional:'备选',done:'已完成',pending:'待确认',cancelled:'已取消',upcoming:'未到达',completed:'已完成',incomplete:'未完成'};
export const safeUrl=v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}};
export const mapUrl=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
export const tripPath=id=>'/trips/'+encodeURIComponent(id);
export const tripIdFromPath=path=>/^\/trips\/([a-zA-Z0-9_-]{1,80})$/.exec(path)?.[1]||'';
export const safeLoginNext=path=>/^\/discover(?:\/[a-z0-9-]{1,36}|\?publish=[a-zA-Z0-9_-]{1,80})?$/.test(path)||path==='/join'||path==='/admin'||path==='/'||tripIdFromPath(path)||/^\/templates\/[a-f0-9-]{36}$/.test(path)||/^\/admin\?trip=[a-zA-Z0-9_-]{1,80}&stop=[a-zA-Z0-9_-]{1,100}$/.test(path)||/^\/(?:admin)?\?trip=[a-zA-Z0-9_-]{1,80}$/.test(path)?path:'/';
export async function parseApiResponse(res){const type=res.headers.get('content-type')||'';if(!type.includes('application/json')){const err=new Error(res.status>=500?`服务器或代理返回错误（HTTP ${res.status}）。请刷新状态后重试。`:'服务器返回了非 JSON 内容，请刷新页面后重试。');err.status=res.status;throw err;}let data;try{data=await res.json();}catch{const err=new Error('服务器响应不完整，请稍后重试。');err.status=res.status;throw err;}if(!res.ok){const err=new Error(data.error||'请求失败');err.status=res.status;throw err;}return data;}
export function accountLabel(user){const name=user.displayName||user.username;return name===user.username?'@'+user.username:name+'（@'+user.username+'）';}
export async function api(path,options={}){let res;try{res=await fetch(path,options);}catch{throw new Error('连接暂时中断，请检查网络后重试。');}return parseApiResponse(res);}
export async function requireSession({owner=false}={}){const s=await api('/api/session');if(!s.authenticated){location.replace('/login?next='+encodeURIComponent(safeLoginNext(location.pathname+location.search))+(location.hash==='#share'&&tripIdFromPath(location.pathname)?'#share':''));throw new Error('请先登录');}if(owner&&s.role!=='owner'){location.replace('/');throw new Error('后台仅供管理员使用');}return s;}
export function downloadJson(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function compareScheduled(a,b){
 if(a===b||!a&&!b)return 0;
 if(!a)return 1;
 if(!b)return -1;
 return a<b?-1:1;
}

export function compareBookingTime(a,b){
 const dateOrder=compareScheduled(a.date,b.date);
 return dateOrder||(a.date?compareScheduled(a.time,b.time):0);
}
