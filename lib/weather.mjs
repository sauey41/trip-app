import {weatherCity} from '../public/route-points.js';

const valid=n=>Number.isFinite(n)&&n>=-100&&n<=75;
const code=n=>Number.isInteger(n)&&n>=0&&n<=99;
export function forecastFor(data,date){
 const {current,daily}=data;
 const i=date?daily?.time?.indexOf(date):-1;
 if(i>=0&&valid(daily.temperature_2m_min?.[i])&&valid(daily.temperature_2m_max?.[i])&&code(daily.weather_code?.[i])){
  return {kind:'forecast',date,low:Math.round(daily.temperature_2m_min[i]),high:Math.round(daily.temperature_2m_max[i]),code:daily.weather_code[i]};
 }
 if(valid(current?.temperature_2m)&&code(current.weather_code)&&current.time){
  return {kind:'current',time:current.time,temp:Math.round(current.temperature_2m),code:current.weather_code};
 }
 return {kind:'unavailable'};
}
export function createWeather({fetchImpl=fetch}={}){
 const cache=new Map();
 async function read(url){
  const response=await fetchImpl(url,{signal:AbortSignal.timeout(5500),redirect:'error'});
  if(!response.ok)throw Error('Weather unavailable');
  return response.json();
 }
 async function load({name,lat,lon}){
  if(lat==null){
   const query=new URLSearchParams({name,count:'5',language:'zh'});
   const {results=[]}=await read('https://geocoding-api.open-meteo.com/v1/search?'+query);
   const place=results.find(p=>p.feature_code?.startsWith('PPL')&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
   if(!place)return null;
   lat=place.latitude;lon=place.longitude;
  }
  const query=new URLSearchParams({latitude:lat,longitude:lon,timezone:'auto',forecast_days:'16',
   current:'weather_code,temperature_2m',daily:'weather_code,temperature_2m_min,temperature_2m_max'});
  return read('https://api.open-meteo.com/v1/forecast?'+query);
 }
 return async day=>{
  const city=weatherCity(day);
  if(!city)return {kind:'unknown'};
  let record=cache.get(city.name);
  if(!record||Date.now()>=record.until){
   if(cache.size>=200)cache.delete(cache.keys().next().value);
   record={until:Date.now()+1800000,promise:load(city).catch(()=>null)};
   cache.set(city.name,record);
  }
  const data=await record.promise;
  const result=forecastFor(data||{},day.date);
  if(result.kind==='unavailable')record.until=Math.min(record.until,Date.now()+60000);
  return {city:city.name,...result};
 };
}
