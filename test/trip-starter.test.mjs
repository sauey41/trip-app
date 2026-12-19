import test from 'node:test';
import assert from 'node:assert/strict';
import {tripDates} from '../public/planner.js';

test('new trips allow an undecided date or a single day',()=>{
 assert.deepEqual(tripDates('',''),['']);
 assert.deepEqual(tripDates('2027-01-12',''),['2027-01-12']);
 assert.deepEqual(tripDates('2027-01-12','2027-01-12'),['2027-01-12']);
});
test('include both ends across year, leap day and seasonal clock changes',()=>{
 assert.deepEqual(tripDates('2027-12-31','2028-01-02'),['2027-12-31','2028-01-01','2028-01-02']);
 assert.deepEqual(tripDates('2028-02-28','2028-03-01'),['2028-02-28','2028-02-29','2028-03-01']);
 assert.equal(tripDates('2027-03-01','2027-04-29').length,60);
});
test('reject invalid, reversed, missing and overlong date ranges before creating a trip',()=>{
 assert.throws(()=>tripDates('','2027-01-01'),/出发/);
 assert.throws(()=>tripDates('2027-02-29',''),/日期/);
 assert.throws(()=>tripDates('2027-01-02','2027-01-01'),/返程/);
 assert.throws(()=>tripDates('2027-03-01','2027-04-30'),/60/);
});
