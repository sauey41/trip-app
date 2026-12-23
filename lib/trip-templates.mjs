import {randomUUID} from 'node:crypto';
import {emptyTrip, validateTrip} from './model.mjs';
import {copyDayWithBranches} from '../public/branches.js';

const dayMs = 86400000;
const midnight = date => Date.parse(date + 'T00:00:00Z');

export function snapshotTemplate(input) {
 const trip = validateTrip(input);
 const days = trip.days.filter(day => !day.demo);
 const anchor = days.map(day=>day.date).filter(Boolean).sort()[0];
 return {
  title: trip.title, cityTo: trip.cityTo, appearance: trip.appearance,
  offsets: days.map((day, index) => day.date && anchor ? (midnight(day.date) - midnight(anchor)) / dayMs : index),
  days: days.map(day => {
   const copy = copyDayWithBranches(day, randomUUID);
   copy.date = '';
   copy.routeGroups.forEach(group => group.preparations.forEach(item => { item.done = false; }));
   copy.stops.forEach(stop => {
    stop.status = stop.status === 'optional' ? 'optional' : 'planned';
    stop.preparations.forEach(item => { item.done = false; });
    delete stop.travelEstimate;
    stop.photos = [];
    stop.url = '';
    stop.mapLink = '';
    delete stop.resourceLabels;
    stop.source = '';
   });
   return copy;
  })
 };
}

export function instantiateTemplate(snapshot, startDate = '') {
 if (typeof startDate !== 'string' || (startDate && (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
     !Number.isFinite(midnight(startDate)) || new Date(midnight(startDate)).toISOString().slice(0,10) !== startDate))) {
  throw Object.assign(new Error('请选择有效的出发日期'), {status:400});
 }
 const days = snapshot.days.map((day, index) => {
  const copy = copyDayWithBranches(day, randomUUID);
  if (startDate) copy.date = new Date(midnight(startDate) + snapshot.offsets[index] * dayMs).toISOString().slice(0,10);
  return copy;
 });
 const dates = days.map(day => day.date).filter(Boolean).sort();
 return validateTrip({...emptyTrip(), title:snapshot.title.slice(0,172)+'（我的行程）', cityTo:snapshot.cityTo,
  appearance:snapshot.appearance, days, startDate:dates[0]||'', endDate:dates.at(-1)||''});
}

export function templateView(template) {
 return {id:template.id, ...template.snapshot, copies:(template.adopters||[]).length};
}
