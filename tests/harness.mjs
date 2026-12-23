import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
export const source=fs.readFileSync('index.html','utf8').replace(/\r\n/g,'\n');
export const script=source.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(source.includes('sha256-'+createHash('sha256').update(script).digest('base64')),'CSP matches');
export function harness(initial={}) {
 const map=new Map(Object.entries(initial));const nodes=new Map();let failKey;const quotas=new Map();
 const fake=()=>({value:'',checked:false,hidden:false,selectedOptions:[{text:'Московский'}],addEventListener(){},replaceChildren(){},append(){},setCustomValidity(){},setAttribute(){},style:{}});
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,fake());return nodes.get(id)},createElement:fake};
 const localStorage={getItem:k=>map.get(k)??null,setItem(k,v){if(failKey===k||String(v).length>(quotas.get(k)??Infinity)){const error=Error('quota');error.name='QuotaExceededError';throw error;}map.set(k,String(v));},removeItem:k=>map.delete(k)};
 const ctx=vm.createContext({document,localStorage,navigator:{locks:{request:async(_,f)=>f()}},window:{addEventListener(){}},Option:function(){return fake()},console});
 vm.runInContext(script,ctx);
 const run=code=>vm.runInContext(code,ctx);
 return {ctx,map,nodes,run,fail(key){failKey=key},limit(key,length){quotas.set(key,length)},value(code){return JSON.parse(run('JSON.stringify('+code+',(_,v)=>typeof v==="bigint"?String(v):v)'))}};
}
export const key='oplata-reysa.history.v1',ext='oplata-reysa.extension.v1',original='oplata-reysa.original.v1',journal='oplata-reysa.transaction.v1';
export const row=(id,date='2026-12-15',net='278400')=>({id,date,net,district:'test',route:'test'});
