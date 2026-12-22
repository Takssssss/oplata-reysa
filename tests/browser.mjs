import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import http from 'node:http';
const baseline=execFileSync('git',['show','baseline-v1.2-c9c98532:index.html']);
const server=http.createServer(async(req,res)=>{try {const page=req.url==='/baseline'?baseline:await readFile(req.url==='/rollback'?'rollback.html':'index.html');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const profile=await mkdtemp(path.join(os.tmpdir(),'reys-test-'));
const edge=process.env.BROWSER_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let socket;let freshServer;let seq=0;const calls=new Map();const errors=[];let acceptDialogs=false;const dialogAnswers=[];
try {
 let port;for(let i=0;i<100&&!port;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{await sleep(100)}}
 if(!port)throw Error('DevTools port missing');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
 socket.onmessage=event=>{const data=JSON.parse(event.data);if(data.id){const call=calls.get(data.id);if(!call)return;calls.delete(data.id);data.error?call.reject(Error(JSON.stringify(data.error))):call.resolve(data.result)}else if(data.method==='Page.javascriptDialogOpening'){socket.send(JSON.stringify({id:++seq,method:'Page.handleJavaScriptDialog',params:{accept:dialogAnswers.length?dialogAnswers.shift():acceptDialogs},...(data.sessionId?{sessionId:data.sessionId}:{})}));}else if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.text);};
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;calls.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 const evaluate=async(expression,sessionId)=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value};
 const navigate=async(route)=>{await send('Page.navigate',{url:origin+route});for(let i=0;i<80;i++){try{if(await evaluate('document.readyState==="complete" && !!document.querySelector("#grid")'))break}catch{}await sleep(100)}await sleep(150)};
 await send('Page.enable');await send('Runtime.enable');
 await navigate('/baseline');
 assert.equal(await evaluate('typeof calculation'),'function');
 assert.equal(await evaluate('calculation(["2234","2703.017","23"],false,false).net.toString()'),'755468');
 const rows=[{id:'one',date:'2026-12-15',net:'278400',district:'test',route:'test'},{id:'two',date:'2026-12-16',net:'278400',district:'test',route:'test'}];
 await evaluate('localStorage.setItem(storageKey,'+JSON.stringify(JSON.stringify(rows))+')');
 await navigate('/index');
 assert.equal(await evaluate('getHistory().length'),2);
 assert.equal(await evaluate('localStorage.getItem(originalKey) && JSON.parse(localStorage.getItem(originalKey)).history'),JSON.stringify(rows));
 assert.equal(await evaluate('calculation(["2234","2703.017","23"],false,false).net.toString()'),'755468');
 await evaluate('document.querySelector("#trip-date").value="2026-12-15";document.querySelector("#trip-date").dispatchEvent(new Event("change"));');
 assert.equal(await evaluate('document.querySelector("#first-period").textContent.includes("2")'),true);
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:780,deviceScaleFactor:1,mobile:true});
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
 // The help guide is closed initially and fits a narrow mobile viewport when opened.
 assert.equal(await evaluate('byId("update-guide").open'),false);
 await evaluate('byId("update-guide").querySelector("summary").click()');
 assert.ok(await evaluate('byId("update-guide").open&&byId("update-guide").querySelectorAll("li").length===6'));
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'expanded update guide overflow');
 await evaluate('byId("update-guide").querySelector("summary").click()');
 assert.equal(await evaluate('byId("update-guide").open'),false);
 assert.equal(await evaluate('byId("usage-guide").open'),false);
 await evaluate('byId("usage-guide").querySelector("summary").click()');
 assert.ok(await evaluate('byId("usage-guide").open&&byId("usage-guide").querySelectorAll("li").length===8'));
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'expanded help overflow');
 await evaluate('byId("usage-guide").querySelector("summary").click()');
 assert.equal(await evaluate('byId("usage-guide").open'),false);

 const fill=async(id,value)=>evaluate('document.getElementById('+JSON.stringify(id)+').value='+JSON.stringify(value)+';document.getElementById('+JSON.stringify(id)+').dispatchEvent(new Event("input",{bubbles:true}));');
 const click=async(id)=>{if(id==='save-trip')await sleep(150);await evaluate('document.getElementById('+JSON.stringify(id)+').click()');await sleep(120)};
 const date='2026-12-15';
 await evaluate('document.querySelector("#district").value="1";document.querySelector("#district").dispatchEvent(new Event("change"));');
 assert.equal(await evaluate('document.querySelector("#rate").value'),'2050');
 await fill('weight-kg','1000');await fill('stops','10');await fill('trip-date',date);
 await evaluate('document.querySelector("#trip-date").dispatchEvent(new Event("change"));document.querySelector("#duty").click();document.querySelector("#trip").requestSubmit();');
 await click('save-trip');await click('save-trip');assert.equal(await evaluate('getHistory().length'),4);
 const addFuel=async(method,ml,amount='')=>{await click('add-fuel');await fill('fuel-date',date);await fill('fuel-method',method);await evaluate('document.querySelector("#fuel-method").dispatchEvent(new Event("change"));');await fill('fuel-litres',ml);await fill('fuel-amount',amount);await evaluate('document.querySelector("#fuel-form").requestSubmit();document.querySelector("#fuel-form").requestSubmit();');await sleep(150)};
 const rect=async()=>evaluate('(()=>{const cell=[...document.querySelectorAll(".day")].find(c=>c.getAttribute("aria-label")?.startsWith("15 декабря"));return [...cell.querySelectorAll(".day-heading,.day-amount")].map(n=>({y:n.getBoundingClientRect().top-cell.getBoundingClientRect().top,height:n.offsetHeight}))})()');
 const prior=await rect();
 await addFuel('main','30,250');await addFuel('main','20,125');await addFuel('hole','12,5','900');await addFuel('personal','15','1500');
 assert.equal(await evaluate('readExtension().fuel.length'),4);
 assert.deepEqual(await rect(),prior);
 assert.equal(await evaluate('document.querySelectorAll(".day[aria-pressed=true] .day-icon:not(:empty)").length'),4);
 const label=await evaluate('document.querySelector(".day[aria-pressed=true]").getAttribute("aria-label")');for(const text of ['Звонок','Основная топливная карта','Карта с дыркой','Личные средства'])assert.ok(label.includes(text));
 assert.ok(await evaluate('document.querySelector("#fuel-list").textContent.includes("72")'));

 await fill('fuel-limit','100');await evaluate('document.querySelector("#limit-form").requestSubmit()');await sleep(150);
 assert.equal(await evaluate('monthlyFuel(readExtension(),"2026-12").remaining.toString()'),'49625');
 for (const width of [320,360,390,430]) {await send('Emulation.setDeviceMetricsOverride',{width,height:780,deviceScaleFactor:1,mobile:true});await sleep(100);assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'overflow '+width);assert.equal(await evaluate('new Set([...document.querySelectorAll(".day")].map(e=>e.getBoundingClientRect().height)).size'),1);}
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(100);
 await evaluate('document.querySelector(".calendar").scrollIntoView()');await sleep(100);
 const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('../v13-calendar-preview.png',Buffer.from(shot.data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:780,deviceScaleFactor:1,mobile:true});
 await evaluate('document.documentElement.style.fontSize="32px"');await sleep(100);
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'200% text overflow');
 await evaluate('document.documentElement.style.fontSize=""');
 await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
 assert.equal(await evaluate('readExtension().fuel.length'),4);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate('document.querySelector("#fuel-list li:nth-child(3) button").click()');await fill('fuel-date','2026-12-16');await evaluate('document.querySelector("#fuel-form").requestSubmit()');await sleep(150);
 assert.equal(await evaluate('readExtension().fuel.find(f=>f.method==="hole").date'),'2026-12-16');
 // Actual same-origin rollback page, then a new saved trip, then return to 1.3.
 const beforeRollback=await evaluate('JSON.stringify(readExtension().fuel)');
 await navigate('/rollback');assert.equal(await evaluate('document.body.textContent.includes("Аварийный режим")'),true);
 await evaluate('document.querySelector("#district").value="1";document.querySelector("#district").dispatchEvent(new Event("change"))');await fill('weight-kg','1000');await fill('stops','10');await fill('trip-date','2026-12-17');await evaluate('document.querySelector("#trip").requestSubmit()');await click('save-trip');
 assert.equal(await evaluate('getHistory().length'),5);
 await navigate('/index');assert.equal(await evaluate('JSON.stringify(readExtension().fuel)'),beforeRollback);assert.equal(await evaluate('getHistory().length'),5);
 // Save simultaneously from two tabs under the real Web Locks implementation.
 const {targetId}=await send('Target.createTarget',{url:origin+'/index'});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});await send('Runtime.enable',{},sessionId);await sleep(300);
 const insertTrip=id=>'lockedHistory(()=>{const current=getHistory();writeHistory([...current,{id:'+JSON.stringify(id)+',date:"2026-12-18",net:"1",district:"test",route:"test"}])})';
 await Promise.all([evaluate(insertTrip('concurrent-a')),evaluate(insertTrip('concurrent-b'),sessionId)]);await sleep(200);
 assert.equal(await evaluate('getHistory().filter(e=>e.id.startsWith("concurrent-")).length'),2);

 await Promise.all([evaluate('Object.defineProperty(navigator,"locks",{value:undefined,configurable:true})'),evaluate('Object.defineProperty(navigator,"locks",{value:undefined,configurable:true})',sessionId)]);
 await Promise.all([evaluate(insertTrip('idb-a')),evaluate(insertTrip('idb-b'),sessionId)]);await sleep(200);assert.equal(await evaluate('getHistory().filter(e=>e.id.startsWith("idb-")).length'),2);
 await evaluate('lockedHistory(()=>writeHistory(getHistory().filter(e=>!e.id.startsWith("idb-"))))');await Promise.all([evaluate('delete navigator.locks'),evaluate('delete navigator.locks',sessionId)]);
 console.log('PASS IndexedDB locking fallback with two tabs');
 const backup=await evaluate('lockedHistory(()=>serializeBackup(getHistory()))');const parsed=JSON.parse(backup);assert.equal(parsed.entries.length,7);assert.equal(parsed.extension.fuel.length,4);
 await send('Target.closeTarget',{targetId});
 // Independent duty and trip deletion, then a persisted draft across reload.
 await fill('trip-date','2026-12-19');await fill('weight-kg','');await fill('stops','');
 await evaluate('document.querySelector("#district").value="1";document.querySelector("#district").dispatchEvent(new Event("change"));document.querySelector("#duty").checked=true;document.querySelector("#duty").dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("#trip").requestSubmit()');await click('save-trip');
 assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-19").length'),1);
 assert.equal(await evaluate('document.querySelector(".day[aria-pressed=true]").classList.contains("duty-only")'),true);
 await fill('weight-kg','1000');await evaluate('document.querySelector("#trip").requestSubmit()');assert.equal(await evaluate('document.querySelector("#save-trip").hidden'),true);
 await fill('stops','10');await evaluate('document.querySelector("#trip").requestSubmit()');await click('save-trip');
 assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-19").length'),2);
 acceptDialogs=true;await evaluate('document.querySelector("#day-list li:first-child button").click()');await sleep(150);
 assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-19").length'),1);
 assert.equal(await evaluate('getHistory().find(e=>e.date==="2026-12-19").kind'),'duty');
 await evaluate('document.querySelector("#day-list li:first-child button").click()');await sleep(150);assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-19").length'),0);
 await fill('weight-kg','2703,017');await fill('stops','23');await click('add-fuel');await fill('fuel-litres','17,125');
 await navigate('/index');assert.equal(await evaluate('document.querySelector("#weight-kg").value'),'2703,017');assert.equal(await evaluate('document.querySelector("#fuel-litres").value'),'17,125');assert.equal(await evaluate('document.querySelector("#fuel-form").hidden'),false);await click('cancel-fuel');
 // Editing main card to a paid operation and moving across a month preserves the original volume and recalculates both.
 await fill('trip-date','2026-12-15');await evaluate('document.querySelector("#trip-date").dispatchEvent(new Event("change"));document.querySelector("#fuel-list li:first-child button").click()');
 await fill('fuel-date','2027-01-01');await fill('fuel-method','hole');await evaluate('document.querySelector("#fuel-method").dispatchEvent(new Event("change"))');await fill('fuel-amount','1000');await evaluate('document.querySelector("#fuel-form").requestSubmit()');await sleep(150);
 assert.equal(await evaluate('monthlyFuel(readExtension(),"2026-12").usage.toString()'),'20125');assert.equal(await evaluate('readExtension().fuel.some(f=>f.date==="2027-01-01"&&f.method==="hole")'),true);
 assert.equal(await evaluate('document.querySelector("#day-title").textContent.includes("₽")'),false);assert.equal(await evaluate('document.querySelector(".day[aria-pressed=true]").getAttribute("aria-label").includes("Карта с дыркой")'),true);
 await evaluate('document.querySelector("#fuel-list li button:nth-of-type(2)").click()');await sleep(150);assert.equal(await evaluate('readExtension().fuel.length'),3);
 assert.equal(await evaluate('Object.keys(readExtension().deleted).some(id=>id.startsWith("fuel:"))'),true);

 // The selected day contains only the moved fuel operation; its cost is never shown as income.
 assert.equal(await evaluate('document.querySelector("#day-title").textContent.includes("₽")'),false);
 console.log('PASS Edge additional UI: duty-only, incomplete form, independent deletion, reload drafts, payment/date edit and delete fuel');
 // Actual export button and file input in a fresh isolated browser context.
 await evaluate('window.capturedBackup=null;downloadBackup=(contents,name)=>{window.capturedBackup={contents,name}}');await click('export-history');
 const full=await evaluate('window.capturedBackup.contents');const originalBackup=JSON.parse(full);assert.equal(originalBackup.entries.length,7);assert.equal(originalBackup.extension.fuel.length,3);
 const importFile=async(contents,sessionId)=>{await evaluate('(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(contents)+'],"test.json",{type:"application/json"}));const input=document.querySelector("#history-file");input.files=transfer.files;input.dispatchEvent(new Event("change"))})()',sessionId);await sleep(250)};
 for(const page of ['/index','/rollback']){
   freshServer=http.createServer(server.listeners('request')[0]);await new Promise(r=>freshServer.listen(0,'127.0.0.1',r));
   const fresh=await send('Target.createTarget',{url:'http://127.0.0.1:'+freshServer.address().port+page});
   const freshSession=(await send('Target.attachToTarget',{targetId:fresh.targetId,flatten:true})).sessionId;
   await send('Runtime.enable',{},freshSession);await send('Page.enable',{},freshSession);await sleep(400);
   assert.equal(await evaluate('getHistory().length',freshSession),0);
   await evaluate('dateInput.value="2026-12-16";dateInput.dispatchEvent(new Event("change"))',freshSession);
   await importFile(full,freshSession);
   assert.equal(await evaluate('getHistory().length',freshSession),7);
   assert.equal(await evaluate('extension.fuel.length',freshSession),3);
   assert.equal(await evaluate('extension.limits["2026-12"]',freshSession),'100000');
   assert.ok(await evaluate('backupStatus.textContent.startsWith("Импорт завершён")',freshSession));
   assert.ok(await evaluate('document.querySelector("#fuel-summary").textContent.includes("Остаток 79,875 л")',freshSession));
   assert.ok(await evaluate('document.querySelector("#fuel-list").textContent.includes("Карта с дыркой")',freshSession));
   if(page==='/rollback')assert.equal(await evaluate('byId("second-period").textContent===money(sum(entries.filter(e=>e.date>="2026-12-16"&&e.date<"2027-01-01")))',freshSession),true);
   else {
     const saved=originalBackup.entries.filter(e=>e.date>='2026-12-16'&&e.date<'2027-01-01').reduce((total,e)=>total+BigInt(e.net),0n);
     const deduction=originalBackup.extension.fuel.filter(f=>f.method==='hole'&&f.date>='2026-12-16'&&f.date<'2027-01-01').reduce((total,f)=>total+BigInt(f.amount),0n);
     const estimate=saved-(deduction*87n+50n)/100n;
     const expected='≈ '+await evaluate('money('+String(estimate>0n?estimate:0n)+'n)',freshSession);
     assert.equal(await evaluate('byId("second-period").textContent',freshSession),expected);
     assert.ok(await evaluate('byId("second-report").textContent.includes(byId("second-period").textContent)&&byId("second-report").textContent.includes("Требуется восстановление начислений")',freshSession));
   }
   await evaluate('window.immediateExport=null;downloadBackup=contents=>{window.immediateExport=contents};byId("export-history").click()',freshSession);await sleep(150);
   const exported=JSON.parse(await evaluate('window.immediateExport',freshSession));assert.deepEqual(exported.entries,originalBackup.entries);assert.deepEqual(exported.extension.fuel,originalBackup.extension.fuel);assert.deepEqual(exported.extension.limits,originalBackup.extension.limits);
   await importFile(full,freshSession);assert.equal(await evaluate('getHistory().length',freshSession),7);assert.equal(await evaluate('extension.fuel.length',freshSession),3);assert.ok(await evaluate('backupStatus.textContent.startsWith("Импорт завершён")',freshSession));
   // A rendering failure after a confirmed write must report the committed import accurately.
   await evaluate('window.savedRender=renderCalendar;renderCalendar=()=>{throw Error("synthetic render failure")}',freshSession);
   await importFile(full,freshSession);assert.ok(await evaluate('backupStatus.textContent.startsWith("Импорт сохранён")',freshSession));
   await evaluate('renderCalendar=window.savedRender;renderCalendar()',freshSession);
   if(page==='/index'){
     await evaluate('byId("clear-limit").click()',freshSession);await sleep(200);
     assert.equal(await evaluate('readExtension().deletedLimits["2026-12"]',freshSession),true);
     dialogAnswers.push(false,true);await importFile(full,freshSession);
     assert.equal(await evaluate('Object.hasOwn(readExtension().limits,"2026-12")',freshSession),false);
     assert.equal(await evaluate('readExtension().deletedLimits["2026-12"]',freshSession),true);
     dialogAnswers.push(true);await importFile(full,freshSession);
     assert.equal(await evaluate('readExtension().limits["2026-12"]',freshSession),'100000');
     assert.equal(await evaluate('Object.hasOwn(readExtension().deletedLimits,"2026-12")',freshSession),false);
   }
   await send('Target.closeTarget',{targetId:fresh.targetId});freshServer.closeAllConnections();freshServer.close();
 }
 console.log('PASS independent review P0-1: import success, immediate data/period/limit, immediate export and retry on both pages; display-only failure distinguished; deleted limit import choices');
 const conflict=structuredClone(originalBackup);conflict.entries.find(e=>e.id==='one').net='1';dialogAnswers.push(false,true);await importFile(JSON.stringify(conflict));assert.equal(await evaluate('getHistory().find(e=>e.id==="one").net'),'278400');
 dialogAnswers.push(true);await importFile(JSON.stringify(conflict));assert.equal(await evaluate('getHistory().find(e=>e.id==="one").net'),'1');
 await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 assert.equal(await evaluate('calculation(["2050","1000","10"],false,false).net.toString()'),'278400');
 await evaluate('lockedHistory(()=>writeHistory([...getHistory(),{id:"offline-test",date:"2026-12-20",net:"1",district:"test",route:"test"}]))');assert.equal(await evaluate('getHistory().some(e=>e.id==="offline-test")'),true);
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 console.log('PASS Edge export/import: actual buttons, empty storage on separate origin, repeated import, conflict preview and keep/replace choices');


 console.log('PASS Edge UI: trip/duty double-click, four fuel records/markers, monthly limit, four widths, date edit, actual rollback and two tabs');

 // Two independent trips with duty on the same date; deleting duty must leave both trips.
 await fill('trip-date','2026-12-21');await evaluate('document.querySelector("#trip-date").dispatchEvent(new Event("change"));document.querySelector("#district").value="1";document.querySelector("#district").dispatchEvent(new Event("change"));document.querySelector("#duty").checked=true;document.querySelector("#duty").dispatchEvent(new Event("input",{bubbles:true}))');
 await fill('weight-kg','1000');await fill('stops','10');await evaluate('document.querySelector("#trip").requestSubmit()');await click('save-trip');await evaluate('document.querySelector("#trip").requestSubmit()');await click('save-trip');
 assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-21").length'),3);assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-21"&&e.kind==="duty").length'),1);
 await fill('rate','2100');assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-21"&&e.kind!=="duty").every(e=>e.net==="278400"&&e.rate==="2050")'),true);
 acceptDialogs=true;await evaluate('document.querySelector("#day-list li:last-child button").click()');await sleep(150);assert.equal(await evaluate('getHistory().filter(e=>e.date==="2026-12-21").length'),2);
 await evaluate('document.querySelector("#trip-date").value="2027-01-01";document.querySelector("#trip-date").dispatchEvent(new Event("change"))');await fill('fuel-limit','0');await evaluate('document.querySelector("#limit-form").requestSubmit()');await sleep(150);assert.equal(await evaluate('readExtension().limits["2026-12"]'),'100000');assert.equal(await evaluate('readExtension().limits["2027-01"]'),'0');
 await evaluate('lockedHistory(()=>writeHistory([...getHistory(),{id:"long-amount",date:"2027-01-01",net:"12345678901234",district:"test",route:"test"}]))');await evaluate('entries=getHistory();renderCalendar()');
 assert.equal(await evaluate('document.querySelector(".day[aria-pressed=true] .day-amount").title===money(12345678901234n)'),true);assert.equal(await evaluate('document.querySelector("#day-title").textContent.includes(money(12345678901234n))'),true);
 console.log('PASS Edge independent duty, manual rate history, separate monthly limits, long exact amounts');

 // Duplicate one unfinished draft into another real tab, save/delete there, reload the stale tab and retry from both pages.
 await navigate('/index');await evaluate('dateInput.value="2027-01-02";dateInput.dispatchEvent(new Event("change"))');await click('add-fuel');await fill('fuel-litres','12,5');
 const staleDraft=await evaluate('sessionStorage.getItem(draftPrefix+"fuel")');const staleId=JSON.parse(staleDraft).id;
 const second=await send('Target.createTarget',{url:origin+'/index'});const staleSession=(await send('Target.attachToTarget',{targetId:second.targetId,flatten:true})).sessionId;
 await send('Runtime.enable',{},staleSession);await send('Page.enable',{},staleSession);await sleep(300);
 await evaluate('sessionStorage.setItem(draftPrefix+"fuel",'+JSON.stringify(staleDraft)+')',staleSession);
 await send('Page.navigate',{url:origin+'/index'},staleSession);await sleep(350);
 await evaluate('byId("fuel-form").requestSubmit()',staleSession);await sleep(200);
 assert.equal(await evaluate('readExtension().fuel.some(f=>f.id==='+JSON.stringify(staleId)+')',staleSession),true);
 acceptDialogs=true;await evaluate('byId("fuel-list").querySelector("li button:nth-of-type(2)").click()',staleSession);await sleep(200);
 assert.equal(await evaluate('readExtension().deleted['+JSON.stringify(staleId)+']',staleSession),true);
 for(const page of ['/index','/rollback']){
   await navigate(page);assert.equal(await evaluate('fuelDraftId'),staleId);assert.equal(await evaluate('fuelForm.hidden'),false);
   await evaluate('fuelForm.requestSubmit()');await sleep(150);
   assert.ok(await evaluate('byId("fuel-status").textContent.includes("удалённой заправке")'));
   assert.equal(await evaluate('readExtension().fuel.some(f=>f.id==='+JSON.stringify(staleId)+')'),false);
   assert.equal(await evaluate('readExtension().deleted['+JSON.stringify(staleId)+']'),true);
   assert.equal(await evaluate('readBackup(serializeBackup(getHistory())).extra.deleted['+JSON.stringify(staleId)+']'),true);
 }

 await navigate('/index');await click('cancel-fuel');await click('add-fuel');await fill('fuel-litres','12,5');const explicitNewId=await evaluate('fuelDraftId');assert.notEqual(explicitNewId,staleId);await evaluate('fuelForm.requestSubmit()');await sleep(150);
 assert.equal(await evaluate('readExtension().fuel.some(f=>f.id==='+JSON.stringify(explicitNewId)+')'),true);assert.equal(await evaluate('readExtension().deleted['+JSON.stringify(staleId)+']'),true);
 await send('Target.closeTarget',{targetId:second.targetId});
 console.log('PASS independent review P0-2: real two tabs, confirmed delete, reload stale draft on index and rollback, own backup round-trip');

 // Historical net remains the principal amount; alternative aggregate calculation is visibly labelled.
 await navigate('/index');await evaluate('lockedHistory(()=>writeHistory([...getHistory(),{id:"historical-88",date:"2027-02-01",net:"8800",gross:"10000",tax:"1200",district:"test",route:"test"},{id:"penny-a",date:"2027-02-16",net:"3",gross:"4",tax:"1",district:"test",route:"test"},{id:"penny-b",date:"2027-02-16",net:"3",gross:"4",tax:"1",district:"test",route:"test"}]))');
 await evaluate('entries=getHistory();dateInput.value="2027-02-01";dateInput.dispatchEvent(new Event("change"))');
 assert.equal(await evaluate('byId("first-period").textContent'),await evaluate('money(8800n)'));
 assert.equal(await evaluate('byId("second-period").textContent'),await evaluate('money(6n)'));
 assert.ok(await evaluate('byId("first-report").textContent.includes(money(8700n)) && byId("first-report").textContent.includes("Разница")'));
 assert.ok(await evaluate('byId("second-report").textContent.includes(money(7n)) && byId("second-report").textContent.includes("Основной итог")'));
 console.log('PASS independent review P0-3: actual calendar preserves 88 rubles/6 kopecks and separately displays 87 rubles/7 kopecks');

 // New P0: a stale calculation must never clear a duty deletion, including a second deletion generation.
 for(const [page,day] of [['/index','2027-03-01'],['/rollback','2027-03-02']]){
   await navigate(page);
   const tab=await send('Target.createTarget',{url:origin+page});const peer=(await send('Target.attachToTarget',{targetId:tab.targetId,flatten:true})).sessionId;
   await send('Runtime.enable',{},peer);await send('Page.enable',{},peer);await sleep(350);
   if(page==='/rollback')await Promise.all([evaluate('Object.defineProperty(navigator,"locks",{value:undefined,configurable:true})'),evaluate('Object.defineProperty(navigator,"locks",{value:undefined,configurable:true})',peer)]);
   const waitFor=async(expression,sessionId)=>{for(let i=0;i<60;i++){if(await evaluate(expression,sessionId))return;await sleep(50);}throw Error('Timed out: '+expression);};
   const calculateDuty=async(sessionId)=>{
     await evaluate('district.value="1";district.dispatchEvent(new Event("change"));byId("weight-kg").value="";byId("stops").value="";dateInput.value='+JSON.stringify(day)+';dateInput.dispatchEvent(new Event("change"));dutyInput.checked=true;dutyInput.dispatchEvent(new Event("input",{bubbles:true}));form.requestSubmit()',sessionId);
     await waitFor('pending?.date==='+JSON.stringify(day)+'&&!byId("save-trip").hidden',sessionId);
   };
   const saveDuty=async(sessionId)=>{await evaluate('byId("save-trip").click()',sessionId);await waitFor('!saving && pending===null',sessionId);};
   const removeDuty=async(sessionId)=>{acceptDialogs=true;await evaluate('byId("day-list").querySelector("li button").click()',sessionId);await waitFor('!hasDuty(getHistory(),'+JSON.stringify(day)+')',sessionId);};
   const id='duty:'+day;
   await calculateDuty();assert.equal(await evaluate('pending.dutyDeletion'),null);
   await calculateDuty(peer);await saveDuty(peer);assert.equal(await evaluate('getHistory().find(e=>e.id==='+JSON.stringify(id)+').net',peer),'174000');await removeDuty(peer);
   const firstToken=await evaluate('readExtension().dutyDeletionTokens['+JSON.stringify(id)+']',peer);assert.ok(firstToken);
   await saveDuty();assert.equal(await evaluate('hasDuty(getHistory(),'+JSON.stringify(day)+')'),false);assert.equal(await evaluate('readExtension().deleted['+JSON.stringify(id)+']'),true);assert.equal(await evaluate('readExtension().dutyDeletionTokens['+JSON.stringify(id)+']'),firstToken);assert.ok(await evaluate('byId("save-status").textContent.includes("Звонок удалён после расчёта")'));
   // Recalculate after observing the first deletion. Another save/delete before this draft completes creates a different token.
   await calculateDuty();assert.equal(await evaluate('pending.dutyDeletion'),firstToken);assert.ok(await evaluate('byId("save-status").textContent.includes("добавит его заново")'));
   await calculateDuty(peer);await saveDuty(peer);await removeDuty(peer);
   const secondToken=await evaluate('readExtension().dutyDeletionTokens['+JSON.stringify(id)+']',peer);assert.notEqual(secondToken,firstToken);
   await saveDuty();assert.equal(await evaluate('hasDuty(getHistory(),'+JSON.stringify(day)+')'),false);assert.equal(await evaluate('readExtension().dutyDeletionTokens['+JSON.stringify(id)+']'),secondToken);assert.ok(await evaluate('byId("save-status").textContent.includes("Звонок удалён после расчёта")'));
   assert.equal(await evaluate('readBackup(serializeBackup(getHistory())).extra.dutyDeletionTokens['+JSON.stringify(id)+']'),secondToken);
   // A new intentional calculation after the latest deletion is allowed and clears only that deletion.
   await calculateDuty();assert.equal(await evaluate('pending.dutyDeletion'),secondToken);await saveDuty();assert.equal(await evaluate('getHistory().find(e=>e.id==='+JSON.stringify(id)+').net'),'174000');assert.equal(await evaluate('Object.hasOwn(readExtension().deleted,'+JSON.stringify(id)+')'),false);assert.equal(await evaluate('Object.hasOwn(readExtension().dutyDeletionTokens,'+JSON.stringify(id)+')'),false);
   await send('Target.closeTarget',{targetId:tab.targetId});
   console.log('PASS new P0: stale duty rejected, repeated deletion generation rejected, intentional re-add allowed on '+page);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS Edge headless: baseline CSP, migration on same origin, calculation, calendar, 320px');
} finally {socket?.close();browser.kill();freshServer?.closeAllConnections();freshServer?.close();server.closeAllConnections();server.close();await sleep(500);if(path.dirname(profile)===os.tmpdir()&&path.basename(profile).startsWith("reys-test-"))await rm(profile,{recursive:true,force:true}).catch(()=>{});}


process.exit(0);
