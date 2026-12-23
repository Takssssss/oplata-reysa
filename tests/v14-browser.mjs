import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import {createHash} from 'node:crypto';
import http from 'node:http';
const require=createRequire(import.meta.url);
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
for(const file of ['index.html','rollback.html']){
  const html=(await readFile(file,'utf8')).replace(/\r\n/g,'\n');
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];assert.ok(html.includes('sha256-'+createHash('sha256').update(script).digest('base64')));
}
const server=http.createServer(async(req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(await readFile(req.url==='/rollback'?'rollback.html':'index.html'));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const engine=process.argv.includes('--webkit')?webkit:chromium;
let browser;
try{
  browser=await engine.launch(engine===chromium?{headless:true,executablePath:process.env.BROWSER_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{headless:true});
  const ctx=await browser.newContext({...devices[engine===webkit?'iPhone 13':'Pixel 7'],acceptDownloads:true});
  const errors=[];const outside=[];let accept=true;let dialogMessage='';
  const add=async route=>{const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('request',req=>{if(req.url().startsWith('http')&&!req.url().startsWith(origin))outside.push(req.url());});p.on('dialog',async d=>{dialogMessage=d.message();await (accept?d.accept():d.dismiss());});await p.goto(origin+route);return p;};
  const a=await add('/');
  const fixture={format:'oplata-reysa.backup.v2',calculationVersion:'1.3',entries:[{id:'sample-trip',date:'2027-01-15',net:'2610000',gross:'3000000',tax:'390000',district:'test',route:'test'}],extension:{schema:1,fuel:[{id:'fuel:sample',date:'2027-01-15',method:'hole',ml:'80000',amount:'400000',comment:''}],limits:{'2027-01':'100000'},deleted:{},deletedLimits:{},dutyDeletionTokens:{},knownIds:['sample-trip'],legacyProfile:null,profileId:'synthetic-v14'}};
  const load=async(p,data)=>{await p.locator('#history-file').setInputFiles({name:'sample.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>backupStatus.textContent.startsWith('Импорт завершён'));};
  await load(a,fixture);await a.locator('#trip-date').fill('2027-01-15');
  const before=await a.evaluate(()=>readSnapshots().length);
  await a.locator('#repair-balance').fill('7300,00');await a.locator('#repair-form button').click();await a.waitForFunction(()=>readExtension().repair?.balance==='730000');
  assert.equal(await a.evaluate(()=>readSnapshots().length),before+1);
  const b=await add('/');await b.locator('#trip-date').fill('2027-01-15');
  const revision=await b.evaluate(()=>readExtension().repair.revision);
  await a.locator('#repair-first').click();await a.waitForFunction(()=>repairAmount(readExtension(),'2027-01-01')===500000n);
  assert.equal(await a.evaluate(()=>readExtension().repair.balance),'230000');
  assert.equal((await a.locator('#first-period').textContent()).replace(/\s/g,''),'18270₽');
  // Repeated same-period writes and an out-of-date second tab may not subtract twice.
  await b.evaluate(async r=>{await toggleRepair('2027-01-01',true,r);},revision);assert.equal(await b.evaluate(()=>readExtension().repair.balance),'230000');
  await a.locator('#repair-second').click();await a.waitForFunction(()=>readExtension().repair.balance==='0');
  assert.equal(await a.evaluate(()=>repairAmount(readExtension(),'2027-01-16').toString()),'230000');
  const snapshot=await a.evaluate(()=>readSnapshots()[0].id);const copy=await a.evaluate(()=>JSON.parse(serializeBackup(getHistory())));
  assert.equal(copy.calculationVersion,'1.4');assert.equal(copy.extension.repair.balance,'0');
  await a.locator('#repair-second').click();await a.waitForFunction(()=>readExtension().repair.balance==='230000');
  await b.evaluate(async r=>{await toggleRepair('2027-01-16',true,r);},revision);assert.equal(await b.evaluate(()=>readExtension().repair.balance),'230000');
  assert.equal(await b.evaluate(()=>repairAmount(readExtension(),'2027-01-16').toString()),'0');
  // Reject a conflicting import, preserving the cancellation. A repeated file does not create duplicates.
  accept=false;await a.locator('#history-file').setInputFiles({name:'older.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(copy))});await a.waitForFunction(()=>backupStatus.textContent.includes('отменён')||backupStatus.textContent.includes('Ошибка'));
  assert.equal(await a.evaluate(()=>repairAmount(readExtension(),'2027-01-16').toString()),'0');accept=true;
  // Prepare a stale duty calculation and fuel draft in the peer before restoring a local copy.
  await b.evaluate(()=>{district.value='1';district.dispatchEvent(new Event('change'));byId('weight-kg').value='';byId('stops').value='';dateInput.value='2027-01-20';dateInput.dispatchEvent(new Event('change'));dutyInput.checked=true;dutyInput.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();});
  await b.waitForFunction(()=>pending?.date==='2027-01-20'&&!byId('save-trip').hidden);
  await b.evaluate(()=>{byId('add-fuel').click();byId('fuel-litres').value='20';});
  // Explicit local replacement may restore a prior hold, but it must make a before-copy.
  await a.locator('.snapshot-panel summary').click();await a.locator('#snapshot-select').selectOption(snapshot);await a.locator('#restore-snapshot').click();await a.waitForFunction(()=>readExtension().repair?.balance==='0');
  assert.equal(await a.evaluate(()=>repairAmount(readExtension(),'2027-01-16').toString()),'230000');
  assert.equal(await a.evaluate(()=>readSnapshots()[1].kind),'before');
  await b.evaluate(()=>byId('save-trip').click());await b.waitForFunction(()=>byId('save-status').textContent.includes('История восстановлена после расчёта'));
  assert.equal(await b.evaluate(()=>hasDuty(getHistory(),'2027-01-20')),false);
  await b.evaluate(()=>fuelForm.requestSubmit());await b.waitForFunction(()=>byId('fuel-status').textContent.includes('История восстановлена'));
  assert.equal(await b.evaluate(()=>readExtension().fuel.length),1);
  const restored=await a.evaluate(()=>JSON.parse(serializeBackup(getHistory())));
  assert.deepEqual(restored.entries,copy.entries);assert.deepEqual(restored.extension.fuel,copy.extension.fuel);assert.deepEqual({...restored.extension.repair,revision:null},{...copy.extension.repair,revision:null});assert.notEqual(restored.extension.repair.revision,copy.extension.repair.revision);
  if(engine===chromium){
    const [download]=await Promise.all([a.waitForEvent('download'),a.locator('#export-history').click()]);
    assert.match(download.suggestedFilename(),/^reysy-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}\.json$/);
    const file=JSON.parse(await readFile(await download.path(),'utf8'));assert.deepEqual(file,restored);
    const clean=await browser.newContext();const receiver=await clean.newPage();await receiver.goto(origin+'/');await load(receiver,file);
    assert.deepEqual(await receiver.evaluate(()=>JSON.parse(serializeBackup(getHistory()))),restored);
    const count=await receiver.evaluate(()=>readSnapshots().length);await load(receiver,file);assert.equal(await receiver.evaluate(()=>readSnapshots().length),count);
    await clean.close();
  }
  await a.goto(origin+'/rollback');await a.waitForFunction(()=>storageReady);await a.locator('#trip-date').fill('2027-01-15');await a.locator('#trip-date').blur();await a.waitForFunction(()=>dateInput.value==='2027-01-15'&&month.getMonth()===0&&month.getFullYear()===2027);assert.equal((await a.locator('#first-period').textContent()).replace(/\s/g,''),'26100₽');
  assert.ok((await a.locator('body').textContent()).includes('без удержаний за топливо и ремонт'));
  assert.deepEqual(await a.evaluate(()=>readExtension().repair),restored.extension.repair);
  await a.goto(origin+'/');await a.waitForFunction(()=>storageReady);await a.locator('#trip-date').fill('2027-01-15');await a.locator('#trip-date').blur();await a.waitForFunction(()=>dateInput.value==='2027-01-15'&&month.getMonth()===0&&month.getFullYear()===2027);assert.equal((await a.locator('#first-period').textContent()).replace(/\s/g,''),'18270₽');
  for(const width of [320,360,390,430]){await a.setViewportSize({width,height:844});assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);}
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log('PASS '+engine.name()+' 1.4: old import, real UI, two tabs, exact financial calculation, cancellation, conflict, snapshot restore, rollback, mobile widths, CSP, no external requests');
}finally{await browser?.close();server.closeAllConnections();server.close();}
