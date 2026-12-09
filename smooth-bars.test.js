import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
test('network bite display advances between snapshots and resets for a new bite or match',()=>{
 let now=1000;
 const c=vm.createContext({performance:{now:()=>now},biteDisplayClocks:new Map(),biteDisplayMatch:null,networkMode:true,spectating:false,snapshotAt:1000});
 vm.runInContext(html.slice(html.indexOf('function syncBiteClocks('),html.indexOf('function leapProgress(')),c);
 const a={name:'player',hp:500,bite:{elapsed:.1}};
 c.syncBiteClocks([a],'round1');assert.equal(c.displayedBiteElapsed(a),.1);
 now=1125;assert.equal(c.displayedBiteElapsed(a),.225);
 a.bite.elapsed=.15;c.syncBiteClocks([a],'round1');assert.equal(c.displayedBiteElapsed(a),.225);
 a.bite=null;c.syncBiteClocks([a],'round1');assert.equal(c.displayedBiteElapsed(a),0);
 a.bite={elapsed:.02};c.syncBiteClocks([a],'round1');assert.equal(c.displayedBiteElapsed(a),.02);
 now=1200;c.syncBiteClocks([a],'round2');assert.equal(c.displayedBiteElapsed(a),.02);
});
test('an input change during an in-flight request is flushed immediately with the latest movement',async()=>{
 let finish;const calls=[];
 const c=vm.createContext({activeRoom:'ROOM',networkBusy:false,controlsPending:false,networkMode:true,playing:true,keys:{KeyD:true},camYaw:0,abilityQueued:false,dashQueued:false,biteActions:[],Math,queueMicrotask,clearKeys(){},notice(){},api:async(path,data)=>{calls.push(data);if(calls.length===1)await new Promise(resolve=>finish=resolve)}});
 const start=html.indexOf('async function sendControls(');vm.runInContext(html.slice(start,html.indexOf('setInterval(()=>sendControls()',start)),c);
 const pending=c.sendControls(true);c.keys.KeyD=false;await c.sendControls(true);assert.equal(calls.length,1);finish();await pending;await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,2);assert.equal(calls[0].x,1);assert.equal(calls[1].x,0);assert.equal(c.networkBusy,false);
});
