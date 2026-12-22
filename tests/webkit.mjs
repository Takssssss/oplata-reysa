import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
const require=createRequire(import.meta.url);
const {webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const input=process.argv[2];
const fixtureEntries=[
  {id:'sample-first',date:'2026-12-01',net:'100012',district:'test',route:'test'},
  {id:'sample-second',date:'2026-12-21',net:'500123',district:'test',route:'test'},
  {id:'duty:2026-12-22',date:'2026-12-22',kind:'duty',net:'174000',district:'',route:''}
];
const fixture={format:'oplata-reysa.backup.v2',calculationVersion:'1.3',entries:fixtureEntries,extension:{
  schema:1,fuel:[{id:'fuel:sample',date:'2026-12-21',method:'hole',ml:'20000',amount:'100000',comment:''}],limits:{'2026-12':'200000'},deleted:{},deletedLimits:{},dutyDeletionTokens:{},knownIds:fixtureEntries.map(e=>e.id),legacyProfile:null,profileId:'sample-profile'
}};
const expected=input?JSON.parse(await readFile(input,'utf8')):fixture;
const fileInput={name:'test-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(expected))};
const total=(start,end)=>expected.entries.filter(e=>e.date>=start&&e.date<end).reduce((sum,e)=>sum+BigInt(e.net),0n);
const firstNet=total('2026-12-01','2026-12-16');
const secondNet=total('2026-12-16','2027-01-01');
const secondDeduction=expected.extension.fuel.filter(f=>f.method==='hole'&&f.date>='2026-12-16'&&f.date<'2027-01-01').reduce((sum,f)=>sum+BigInt(f.amount),0n);
const estimate=secondNet-(secondDeduction*87n+50n)/100n;
const compactMoney=cents=>String(cents/100n)+(cents%100n===0n?'':','+String(cents%100n).padStart(2,'0'))+'₽';
const compact=text=>text.replace(/\s/g,'');
const firstLabel=compactMoney(firstNet)+'*';
const secondLabel='≈'+compactMoney(estimate>0n?estimate:0n);
const server=http.createServer(async(req,res)=>{
  const file=req.url==='/rollback'?'rollback.html':'index.html';
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(await readFile(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await webkit.launch({headless:true});
  const context=await browser.newContext({...devices['iPhone 13'],acceptDownloads:true});
  const errors=[];
  const newPage=async route=>{const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());await page.goto(origin+route);return page;};
  const page=await newPage('/');
  const help=page.locator('#usage-guide');
  assert.equal(await help.evaluate(node=>node.open),false);
  await page.setViewportSize({width:320,height:844});
  await help.locator('summary').click();
  assert.equal(await help.evaluate(node=>node.open),true);
  assert.equal(await help.locator('li').count(),8);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await help.locator('summary').click();
  assert.equal(await help.evaluate(node=>node.open),false);
  const updateGuide=page.locator('#update-guide');
  assert.equal(await updateGuide.evaluate(node=>node.open),false);
  await updateGuide.locator('summary').click();
  assert.equal(await updateGuide.evaluate(node=>node.open),true);
  assert.equal(await updateGuide.locator('li').count(),6);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await updateGuide.locator('summary').click();
  assert.equal(await updateGuide.evaluate(node=>node.open),false);
  console.log('PASS WebKit collapsed help, mobile layout and disclosure');
  await page.locator('#history-file').setInputFiles(fileInput);
  await page.waitForFunction(()=>backupStatus.textContent.startsWith('Импорт завершён'));
  const history=await page.evaluate(()=>getHistory());
  const fuel=await page.evaluate(()=>readExtension().fuel);
  assert.deepEqual(history,expected.entries);assert.deepEqual(fuel,expected.extension.fuel);
  await page.locator('#trip-date').fill('2026-12-22');
  await page.waitForFunction(()=>byId('second-period').textContent.startsWith('≈ '));
  const actual=await page.evaluate(()=>({first:byId('first-period').textContent,second:byId('second-period').textContent,details:byId('second-report').textContent,overflow:document.documentElement.scrollWidth>innerWidth}));
  assert.equal(compact(actual.first),firstLabel);assert.equal(compact(actual.second),secondLabel);assert.ok(actual.details.includes('Требуется восстановление начислений'));assert.equal(actual.overflow,false);
  for(const width of [320,360,390,430]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);}
  console.log('PASS WebKit iPhone emulation: JSON import, correct approximate and exact amounts, layout at four widths');
  // Exercise the mobile file-sharing branch with an intercepted native share target.
  await page.evaluate(()=>{window.sharedBackup=null;Object.defineProperty(navigator,'canShare',{value:()=>true,configurable:true});Object.defineProperty(navigator,'share',{value:async data=>{window.sharedBackup={name:data.files[0].name,contents:await data.files[0].text()};},configurable:true});});
  await page.locator('#export-history').click();await page.waitForFunction(()=>window.sharedBackup!==null);
  const shared=await page.evaluate(()=>window.sharedBackup);assert.ok(shared.name.endsWith('.json'));const imported=JSON.parse(shared.contents);assert.deepEqual(imported.entries,history);assert.deepEqual(imported.extension.fuel,fuel);assert.deepEqual(imported.extension.limits,expected.extension.limits);
  // Exercise the real Blob download when native file sharing is unavailable.
  await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true}));
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export-history').click()]);
  const downloaded=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.deepEqual(downloaded,imported);
  // Reimport in an isolated WebKit context to check the actual JSON file exchange.
  const clean=await browser.newContext({...devices['iPhone 13']});const receiver=await clean.newPage();await receiver.goto(origin+'/');await receiver.locator('#history-file').setInputFiles({name:shared.name,mimeType:'application/json',buffer:Buffer.from(shared.contents)});await receiver.waitForFunction(()=>backupStatus.textContent.startsWith('Импорт завершён'));assert.deepEqual(await receiver.evaluate(()=>getHistory()),history);assert.deepEqual(await receiver.evaluate(()=>readExtension().fuel),fuel);await clean.close();
  console.log('PASS WebKit JSON export/share branch (mocked share target), actual download and clean-context import');
  await page.goto(origin+'/rollback');await page.locator('#trip-date').fill('2026-12-22');assert.equal(compact(await page.locator('#second-period').textContent()),compactMoney(secondNet));assert.deepEqual(await page.evaluate(()=>readExtension().fuel),fuel);
  await page.goto(origin+'/');await page.locator('#trip-date').fill('2026-12-22');assert.equal(compact(await page.locator('#second-period').textContent()),secondLabel);assert.deepEqual(await page.evaluate(()=>getHistory()),history);
  console.log('PASS WebKit same-origin rollback and return preserve history and fuel');
  // A stale duty calculation may not restore a deletion, also through IndexedDB locking.
  for(const [route,day] of [['/','2027-03-01'],['/rollback','2027-03-02']]){
    await page.goto(origin+route);const peer=await newPage(route);
    if(route==='/rollback')for(const tab of [page,peer])await tab.evaluate(()=>Object.defineProperty(navigator,'locks',{value:undefined,configurable:true}));
    const calculate=async tab=>{await tab.evaluate(date=>{district.value='1';district.dispatchEvent(new Event('change'));byId('weight-kg').value='';byId('stops').value='';dateInput.value=date;dateInput.dispatchEvent(new Event('change'));dutyInput.checked=true;dutyInput.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();},day);await tab.waitForFunction(()=>pending!==null&&!byId('save-trip').hidden);};
    const save=async tab=>{await tab.locator('#save-trip').click();await tab.waitForFunction(()=>!saving&&pending===null);};
    await calculate(page);await calculate(peer);await save(peer);await peer.locator('#day-list li button').click();await peer.waitForFunction(date=>!hasDuty(getHistory(),date),day);
    const token=await peer.evaluate(date=>readExtension().dutyDeletionTokens['duty:'+date],day);assert.ok(token);
    await save(page);assert.equal(await page.evaluate(date=>hasDuty(getHistory(),date),day),false);assert.equal(await page.evaluate(date=>readExtension().dutyDeletionTokens['duty:'+date],day),token);assert.ok((await page.locator('#save-status').textContent()).includes('Звонок удалён после расчёта'));
    await calculate(page);await save(page);assert.equal(await page.evaluate(date=>getHistory().find(e=>e.id==='duty:'+date).net,day),'174000');await peer.close();
    console.log('PASS WebKit stale-duty regression '+route);
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.closeAllConnections();server.close();}
