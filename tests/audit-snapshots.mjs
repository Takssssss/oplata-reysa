import assert from 'node:assert/strict';
import {harness,key,ext,journal} from './harness.mjs';
const makeRows=count=>Array.from({length:count},(_,i)=>({id:'synthetic-trip-'+i,date:'2027-01-15',net:'2610000',gross:'3000000',tax:'390000',district:'Test district',route:'Test route',driver:'Test driver',weightKg:'2703.017',stops:'23',rate:'2234',calculationVersion:'1.2-trip'}));
for(const count of [500,1000,1800]){
  const a=harness();a.ctx.rows=makeRows(count);a.run('writeState(rows,prepareStorage().extra)');
  for(let day=1;day<=8;day++)for(let event=0;event<3;event++){
    a.ctx.day=day;a.ctx.event=event;
    a.run('const state'+day+'_'+event+'=prepareStorage();setRepairBalance(state'+day+'_'+event+'.extra,String(day*10000+event),state'+day+'_'+event+'.extra.repair?.revision??null);writeState(state'+day+'_'+event+'.history,state'+day+'_'+event+'.extra)');
    assert.equal(a.value('readSnapshots()[0].backup.extension.repair.balance'),String(day*10000+event),`${count} rows day ${day} event ${event}`);
  }
  assert.ok(a.value('localStorage.getItem(snapshotKey).length')<=1500000);
  a.run('writeHistory(getHistory().slice(1))');assert.equal(a.value('getHistory().length'),count-1);
  assert.equal(a.value('readSnapshots().find(item=>item.kind==="before").backup.entries.length'),count);
  assert.equal(a.value('readSnapshots()[0].backup.entries.length'),count-1);
  const before=a.value('readSnapshots().find(item=>item.kind==="before").id');a.ctx.before=before;a.run('restoreLocalSnapshot(before)');assert.equal(a.value('getHistory().length'),count);
  assert.ok(a.value('localStorage.getItem(snapshotKey).length')<=1500000);
  console.log('PASS large snapshot rotation, deletion and restore:',count);
}
const a=harness();a.ctx.rows=makeRows(4000);a.run('writeState(rows,prepareStorage().extra)');
const previous=a.value('getHistory().length');a.run('writeHistory(getHistory().slice(1))');assert.equal(a.value('getHistory().length'),previous-1);
assert.ok(a.value('readSnapshots().some(item=>item.kind==="before"&&item.backup.entries.length===4000)'),'safety retained when before+after exceed budget');
assert.ok(a.value('localStorage.getItem(snapshotIssueKey)'),'warning persisted');const reloaded=harness(Object.fromEntries(a.map));assert.ok(reloaded.value('localStorage.getItem(snapshotIssueKey)'));
const oversized=harness();oversized.ctx.rows=makeRows(7500);oversized.run('writeState(rows,prepareStorage().extra)');assert.equal(oversized.value('getHistory().length'),7500);const raw=oversized.map.get(key);assert.throws(()=>oversized.run('writeHistory(getHistory().slice(1))'),/страховочн/i);assert.equal(oversized.map.get(key),raw);assert.equal(oversized.map.has(journal),false);assert.ok(oversized.value('localStorage.getItem(snapshotIssueKey)'));
console.log('PASS one-copy capacity, preserved safety and persistent warning');
const days=harness();days.ctx.rows=makeRows(1000);days.run('writeState(rows,prepareStorage().extra)');
for(let day=1;day<=8;day++)for(let event=0;event<3;event++){days.ctx.day=day;days.ctx.event=event;days.run('recordSnapshot(getHistory(),readExtension(),"after",new Date(2027,0,day,12,event))');assert.equal(days.value('readSnapshots()[0].day'),'2027-01-'+String(day).padStart(2,'0'));}
assert.ok(days.value('localStorage.getItem(snapshotKey).length')<=1500000);
const oneSize=days.value('JSON.stringify([readSnapshots()[0]]).length');days.limit('oplata-reysa.snapshots.v1',oneSize*2+10);days.run('recordSnapshot(getHistory(),readExtension(),"after",new Date(2027,0,9,12))');assert.equal(days.value('readSnapshots()[0].day'),'2027-01-09');assert.ok(days.value('readSnapshots().length')<=2);assert.equal(days.value('localStorage.getItem(snapshotIssueKey)'),null);
// An interrupted destructive transaction keeps the protected safety snapshot through recovery.
const crash=harness();crash.ctx.rows=makeRows(4000);crash.run('writeState(rows,prepareStorage().extra)');crash.fail(ext);assert.throws(()=>crash.run('writeHistory(getHistory().slice(1))'));assert.ok(crash.map.has(journal));const safety=JSON.parse(crash.map.get(journal)).safetyId;crash.fail(null);crash.run('prepareStorage()');assert.equal(crash.value('getHistory().length'),3999);crash.ctx.safety=safety;assert.ok(crash.value('readSnapshots().some(item=>item.id===safety&&item.backup.entries.length===4000)'));assert.ok(crash.value('localStorage.getItem(snapshotIssueKey)'));
console.log('PASS multiple days under size limit, quota-based pruning and protected crash recovery');
