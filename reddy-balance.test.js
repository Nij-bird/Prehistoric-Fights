import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as game from './game.js';
import {encounterActors} from './encounter.js';
const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
const client=vm.createContext({Math,D:game.D,actors:[],particles:[],burst(){},say(){},shake:0});
vm.runInContext(html.slice(html.indexOf('const COMBAT='),html.indexOf('function start(')),client);
for(const [label,c] of [['server',game],['browser',client]]){
 test(label+': Trivial Terror clears existing bite reload for five seconds, retains buffs and restores normal reload',()=>{
  const a=c.actor(0,0),b=c.actor(3,2);a.a=Math.PI/2;a.cd=.5;
  assert.equal(c.ability(a),true);assert.equal(a.buff,5);assert.equal(a.cd,0);assert.equal(c.effectiveSpeed(a),110);assert.equal(c.biteReloadTime(a),0);
  for(let n=0;n<2;n++){c.attack(a,b,true);assert.ok(a.bite);c.tickCombat(a,.5,b);c.attack(a,b,false);assert.equal(a.biteLast.damage,100);assert.equal(a.cd,0)}
  c.attack(a,b,true);c.tickCombat(a,.1,b);c.attack(a,b,false);assert.equal(a.bitePopup,'MISS');assert.equal(a.cd,0);
  c.tickCombat(a,3.9,b);assert.ok(a.buff<1e-9);assert.equal(c.effectiveSpeed(a),90);c.startBiteReload(a);assert.ok(a.cd>.6);assert.ok(Math.abs(a.abilityCd-15)<1e-9);
 });
 test(label+': Jersey dive deals 200 inside six units and misses beyond the reduced radius',()=>{
  const a=c.actor(6,0),target=c.actor(3,0),inside=c.actor(1,6),outside=c.actor(1,6.01);
  c.ability(a,false,target);c.ability(a,false,target);c.tickCombat(a,.5,[inside,outside]);assert.equal(inside.hp,600);assert.equal(outside.hp,800);
 });
}
test('pre-update encounter replays retain original Reddy and Jersey balance',()=>{
 const [reddy,jersey]=encounterActors(0,123,10,{opponent:6});assert.equal(reddy.d.duration,3);assert.equal(reddy.d.zeroBiteReload,false);assert.equal(jersey.hp,300);assert.equal(jersey.d.diveDamage,300);assert.equal(jersey.d.diveRadius,7);
 const [current,boss]=encounterActors(0,123,11,{opponent:6});assert.equal(current.d.duration,5);assert.equal(boss.hp,450);assert.equal(boss.d.diveDamage,200);
});
