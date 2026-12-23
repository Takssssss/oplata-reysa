import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import http from 'node:http';
const require=createRequire(import.meta.url);
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='62ab573f828e7f79a452d7b4ad031db6c2b7df70';
const oldPages=new Map([['/v13',execFileSync('git',['show',base+':index.html'])],['/v13-rollback',execFileSync('git',['show',base+':rollback.html'])]]);
const server=http.createServer(async(req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(oldPages.get(req.url)??await readFile(req.url==='/rollback'?'rollback.html':'index.html'));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const engine=process.argv.includes('--webkit')?webkit:chromium;
let browser;
try{
  browser=await engine.launch(engine===chromium?{headless:true,executablePath:process.env.BROWSER_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{headless:true});
  const context=await browser.newContext({...devices[engine===webkit?'iPhone 13':'Pixel 7'],acceptDownloads:true});const errors=[];
  const add=async route=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(origin+route);return page;};
  const legacy=await add('/v13');await legacy.waitForFunction(()=>storageReady);
  const rows=Array.from({length:1000},(_,i)=>({id:'synthetic-'+i,date:'2027-01-'+String(i%28+1).padStart(2,'0'),net:'2610000',gross:'3000000',tax:'390000',district:'Test district',route:'Test route',driver:'Test driver',weightKg:'2703.017',stops:'23',rate:'2234',calculationVersion:'1.2-trip'}));
  const input={format:'oplata-reysa.backup.v2',calculationVersion:'1.3',entries:rows,extension:{schema:1,fuel:[],limits:{'2027-01':'100000'},deleted:{},deletedLimits:{},dutyDeletionTokens:{},knownIds:rows.map(e=>e.id),legacyProfile:null,profileId:'synthetic-old'}};
  await legacy.locator('#history-file').setInputFiles({name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});await legacy.waitForFunction(()=>backupStatus.textContent.startsWith('Импорт завершён'));
  const raw=await legacy.evaluate(()=>localStorage.getItem(storageKey));assert.equal(await legacy.evaluate(()=>readExtension().schema),1);
  await legacy.evaluate(()=>{district.value='1';district.dispatchEvent(new Event('change'));byId('weight-kg').value='';byId('stops').value='';dateInput.value='2027-01-20';dateInput.dispatchEvent(new Event('change'));dutyInput.checked=true;dutyInput.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();});
  await legacy.waitForFunction(()=>pending?.date==='2027-01-20'&&!byId('save-trip').hidden);
  const modern=await add('/');await modern.waitForFunction(()=>storageReady&&readExtension().schema===2);assert.equal(await modern.evaluate(()=>localStorage.getItem(storageKey)),raw);assert.equal(await modern.evaluate(()=>readExtension().limits['2027-01']),'100000');
  await modern.locator('#trip-date').fill('2027-01-15');await modern.locator('#trip-date').blur();
  for(let i=1;i<=12;i++){
    const value=String(7000+i);await modern.locator('#repair-balance').fill(value);await modern.locator('#repair-form button').click();
    await modern.waitForFunction(expected=>readExtension().repair?.balance===expected,String((7000+i)*100));
    assert.equal(await modern.evaluate(()=>readSnapshots()[0].backup.extension.repair.balance),String((7000+i)*100));
  }
  assert.ok(await modern.evaluate(()=>localStorage.getItem(snapshotKey).length<=snapshotBudget));
  // Old snapshots rotate; a destructive operation can create a current safety copy even with 1,000 active trips.
  const before=await modern.evaluate(()=>getHistory().length);await modern.locator('#day-list li button').first().click();await modern.waitForFunction(count=>getHistory().length===count-1,before);
  const safety=await modern.evaluate(()=>readSnapshots().find(item=>item.kind==='before').id);
  await modern.locator('.snapshot-panel summary').click();await modern.locator('#snapshot-select').selectOption(safety);await modern.locator('#restore-snapshot').click();await modern.waitForFunction(count=>getHistory().length===count,before);assert.equal(await modern.evaluate(()=>readExtension().schema),2);
  assert.equal(await modern.evaluate(()=>getHistory().some(e=>e.id==='duty:2027-01-20')),false);
  // An already-loaded v1.3 page must fail its own schema guard under the history lock.
  await legacy.evaluate(()=>byId('save-trip').click());await legacy.waitForFunction(()=>byId('save-status').textContent.includes('формат дополнительных данных'));
  assert.equal(await modern.evaluate(()=>getHistory().some(e=>e.id==='duty:2027-01-20')),false);
  await legacy.evaluate(()=>byId('export-history').click());await legacy.waitForFunction(()=>!byId('export-recovery').hidden&&byId('backup-status').textContent.includes('формат дополнительных данных'));
  const oldRollback=await add('/v13-rollback');await oldRollback.waitForFunction(()=>byId('day-title').textContent.includes('История недоступна'));assert.equal(await modern.evaluate(()=>getHistory().length),1000);
  // The new rollback operates normally and preserves repair state and snapshots.
  const backup=await modern.evaluate(()=>JSON.parse(serializeBackup(getHistory())));const currentRollback=await add('/rollback');await currentRollback.waitForFunction(()=>storageReady);assert.deepEqual(await currentRollback.evaluate(()=>JSON.parse(serializeBackup(getHistory()))),backup);
  await currentRollback.evaluate(()=>{district.value='1';district.dispatchEvent(new Event('change'));byId('weight-kg').value='';byId('stops').value='';dateInput.value='2027-01-20';dateInput.dispatchEvent(new Event('change'));dutyInput.checked=true;dutyInput.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();});await currentRollback.waitForFunction(()=>pending&&!byId('save-trip').hidden);await currentRollback.evaluate(()=>byId('save-trip').click());await currentRollback.waitForFunction(()=>hasDuty(getHistory(),'2027-01-20'));
  await modern.reload();await modern.waitForFunction(()=>storageReady&&hasDuty(getHistory(),'2027-01-20'));assert.equal(await modern.evaluate(()=>readExtension().repair.balance),backup.extension.repair.balance);
  assert.equal(await modern.evaluate(()=>readSnapshots()[0].backup.entries.length),1001);
  // Manage only a selected local copy, never the active financial history.
  const count=await modern.evaluate(()=>readSnapshots().length);await modern.locator('.snapshot-panel summary').click();await modern.locator('#delete-snapshot').click();await modern.waitForFunction(n=>readSnapshots().length===n-1,count);assert.equal(await modern.evaluate(()=>getHistory().length),1001);
  if(engine===chromium){
    // Real storage quota, in the disposable test context only. Leave enough space for a readable warning but not a full snapshot.
    await modern.locator('#trip-date').fill('2027-01-15');await modern.locator('#trip-date').blur();
    const saved=await modern.evaluate(()=>localStorage.getItem(storageKey));
    const filled=await modern.evaluate(()=>{localStorage.removeItem(snapshotKey);let low=0,high=8*1024*1024;while(high-low>1){const mid=Math.floor((low+high)/2);try{localStorage.setItem('audit-quota-filler','x'.repeat(mid));low=mid;}catch{high=mid;}}localStorage.setItem('audit-quota-filler','x'.repeat(Math.max(0,low-4096)));return low;});assert.ok(filled>0&&filled<8*1024*1024-1);
    await modern.locator('#day-list li button').first().click();await modern.waitForFunction(()=>byId('snapshot-alert').textContent.includes('страховочную'));
    assert.equal(await modern.evaluate(()=>localStorage.getItem(storageKey)),saved);assert.equal(await modern.evaluate(()=>localStorage.getItem(journalKey)),null);assert.ok(await modern.locator('#snapshot-alert').isVisible());
    await modern.reload();await modern.waitForFunction(()=>storageReady&&byId('snapshot-alert').textContent.includes('страховочную'));assert.ok(await modern.locator('#snapshot-alert').isVisible());assert.equal(await modern.evaluate(()=>localStorage.getItem(storageKey)),saved);
    await modern.evaluate(()=>localStorage.removeItem('audit-quota-filler'));
    console.log('PASS real Chromium quota: destructive operation blocked, warning visible after reload, primary history intact');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS '+engine.name()+': 1000 trips migration, rotating copies, real delete/restore, cross-version stale duty/export/old rollback blocked, v1.4 rollback and local copy management');
}finally{await browser?.close();server.closeAllConnections();server.close();}
