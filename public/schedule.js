function minutes(clock){
 return Number(clock.slice(0,2))*60+Number(clock.slice(3));
}
function clock(total){
 const value=Math.max(0,Math.min(1439,total));
 return String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
}
const timeRange=(start,end)=>start===end?clock(start):clock(start)+'–'+clock(end);

export function stopTimeText(stop,day,values={}){
 const timing=stop.timing;
 if(timing){
  const picked=!!timing.variant&&day?.routeGroups?.some(group=>group.selectedOptionId===timing.variant.optionId);
  const reading=values[timing.anchor];
  if(/^([01]\d|2[0-3]):[0-5]\d$/.test(reading||'')&&timing.offsets){
   const [startMin,startMax,endMin,endMax]=(picked&&timing.variant?.offsets)||timing.offsets;
   const anchor=minutes(reading),from=anchor+startMin,to=anchor+startMax;
   const endFrom=anchor+endMin,endTo=anchor+endMax;
   const cutoff=timing.deadline?minutes(timing.deadline):undefined;
   if(cutoff!==undefined&&(from>=cutoff||timing.requireWindow&&endFrom>=cutoff))return '时间不足 · 建议跳过本站';
   const finish=bound=>Math.min(bound,cutoff??1439);
   if(from===to&&from===endFrom&&from===endTo)return '预计 '+clock(finish(from));
   return '预计 '+timeRange(from,finish(to))+' 到 · '+timeRange(finish(endFrom),finish(endTo))+' 结束'+(cutoff!==undefined&&endTo>cutoff?'（需缩短）':'');
  }
  return (picked&&timing.variant.label)||timing.label;
 }
 return stop.time?[stop.time,stop.endTime].filter(Boolean).join(' – '):stop.endTime?'截至 '+stop.endTime:'时间待定';
}
