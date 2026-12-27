import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {invalid} from './guide-filter.mjs';

const broken=()=>invalid('无法清理图片信息，请取消选择这张图，或重新上传 JPG / PNG。');
// Retain image data, never the source filename, EXIF, XMP, comments or trailing bytes.
export function stripMetadata(bytes){
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){
  const parts=[bytes.subarray(0,8)];
  let data=false;
  for(let i=8;i+12<=bytes.length;){
   const end=i+12+bytes.readUInt32BE(i);
   if(end>bytes.length)throw broken();
   const tag=bytes.toString('latin1',i+4,i+8);
   if(i===8&&tag!=='IHDR')throw broken();
   if(['IHDR','PLTE','tRNS','IDAT','IEND'].includes(tag))parts.push(bytes.subarray(i,end));
   if(tag==='IDAT')data=true;
   if(tag==='IEND'&&data)return Buffer.concat(parts);
   i=end;
  }
  throw broken();
 }
 if(bytes[0]!==255||bytes[1]!==216)throw broken();
 const parts=[bytes.subarray(0,2)];
 let scan=false;
 for(let i=2;i<bytes.length;){
  if(bytes[i]!==255)throw broken();
  while(bytes[i+1]===255)i++;
  const marker=bytes[i+1];
  if(marker===217&&scan)return Buffer.concat([...parts,bytes.subarray(i,i+2)]);
  if(i+4>bytes.length)throw broken();
  const end=i+2+bytes.readUInt16BE(i+2);
  if(end<i+4||end>bytes.length)throw broken();
  if(![192,193,194,196,218,219,221,254].includes(marker)&&!(marker>=224&&marker<=239))throw broken();
  if(marker<224)parts.push(bytes.subarray(i,end));
  i=end;
  if(marker!==218)continue;
  scan=true;
  while(i<bytes.length){
   if(bytes[i]!==255){i++;continue;}
   const next=bytes[i+1];
   if(next===0||next>=208&&next<=215){i+=2;continue;}
   break;
  }
  parts.push(bytes.subarray(end,i));
 }
 throw broken();
}

export function guideMedia(directory){
 const path=id=>join(directory,'attachments',id);
 async function eligible(trip,tripId,userId,days){
  const excluded=new Set([...trip.bookings,...trip.tickets].map(r=>r.attachment?.id));
  let count=0;
  for(const stop of days.flatMap(d=>d.stops)){
   const images=[];
   for(const photo of stop.photos){
    if(count>=80||excluded.has(photo.id)||!/^[a-f0-9-]{36}\.(jpg|png)$/.test(photo.id))continue;
    const access=await readFile(path(photo.id+'.access.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(access?.tripId===tripId&&access.userId===userId){
     images.push(photo.id);count++;
    }
   }
   stop.photos=images;
  }
 }
 async function save(id,created){
  const bytes=stripMetadata(await readFile(path(id)));
  const file=randomUUID()+'.'+id.split('.').at(-1);
  await writeFile(path(file),bytes,{mode:0o600,flag:'wx'});
  created.push(file);
  await writeFile(path(file+'.access.json'),JSON.stringify({guide:true}),{mode:0o600,flag:'wx'});
  return file;
 }
 async function discard(files){
  await Promise.allSettled(files.flatMap(id=>[unlink(path(id)),unlink(path(id+'.access.json'))]));
 }
 return {eligible,save,discard,read:id=>readFile(path(id))};
}
