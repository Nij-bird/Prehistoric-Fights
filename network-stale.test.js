import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actor,attack} from './game.js';
import {stepFfa} from './championship.js';
import {readFileSync} from 'node:fs';
test('650ms input gaps retain movement and held bites; disconnected controls stop after 1.5 seconds',()=>{
 const a=actor(0,0),b=actor(1,3);a.name='alpha';b.name='bravo';a.a=Math.PI/2;attack(a,b,true);
 const p={name:'alpha',a,input:{x:1,z:0},last:Date.now()-650,biteStartedAt:performance.now()-650};
 const room={phase:'playing',arena:{radius:44},players:[p,{name:'bravo',a:b,input:{x:0,z:0},last:Date.now()}]};
 stepFfa(room,.05,performance.now());assert.ok(a.x>0);assert.ok(a.bite);
 p.last=Date.now()-1600;const x=a.x;stepFfa(room,.05,performance.now());assert.equal(a.x,x);assert.equal(a.bite,null);
 const source=readFileSync(new URL('./server.js',import.meta.url),'utf8');assert.equal((source.match(/Date.now\(\)-p.last>1500/g)||[]).length,2);
});
