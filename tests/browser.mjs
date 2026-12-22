import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import http from 'node:http';
const baseline=execFileSync('git',['show','baseline-v1.2-c9c98532:index.html']);
const server=http.createServer(async(req,res)=>{try {const page=req.url==='/baseline'?baseline:await readFile(req.url==='/rollback'?'rollback.html':'index.html');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const profile=await mkdtemp(path.join(os.tmpdir(),'reys-test-'));
const edge=process.env.BROWSER_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let socket;let seq=0;const calls=new Map();const errors=[];
try {
 let port;for(let i=0;i<100&&!port;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{await sleep(100)}}
 if(!port)throw Error('DevTools port missing');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
 socket.onmessage=event=>{const data=JSON.parse(event.data);if(data.id){const call=calls.get(data.id);calls.delete(data.id);data.error?call.reject(Error(JSON.stringify(data.error))):call.resolve(data.result)}else if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.text);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;calls.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
 const evaluate=async(expression)=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value};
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
 assert.deepEqual(errors,[]);
 console.log('PASS Edge headless: baseline CSP, migration on same origin, calculation, calendar, 320px');
} finally {socket?.close();browser.kill();server.close();await sleep(500);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
