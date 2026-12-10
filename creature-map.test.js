import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
test('FPS uses actual render timestamps at 60 and 10 FPS and hides outside matches',()=>{
 const panel={hidden:true,textContent:''},menu={style:{display:'none'}};
 const c=vm.createContext({$:id=>id==='gameFps'?panel:menu,playing:true,spectating:false,document:{hidden:false},fpsFrames:0,fpsSince:null,Math});
 vm.runInContext(html.slice(html.indexOf('function updateGameFps('),html.indexOf('let last=performance.now(),hudClock=0;')),c);
 c.updateGameFps(0);for(let i=1;i<=30;i++)c.updateGameFps(i*1000/60);assert.equal(panel.textContent,'FPS 60');assert.equal(panel.hidden,false);
 c.playing=false;c.updateGameFps(600);assert.equal(panel.hidden,true);c.playing=true;c.updateGameFps(1000);for(let i=1;i<=5;i++)c.updateGameFps(1000+i*100);assert.equal(panel.textContent,'FPS 10');
 c.document.hidden=true;c.updateGameFps(5000);assert.equal(panel.hidden,true);assert.equal(c.fpsSince,null);
});
test('plain ground has a constant small mesh for every map size and caches until radius changes',()=>{
 const uploads=[],draws=[];let meshes=0,deleted=0;
 const c=vm.createContext({Math,COMBAT:{arenaRadius:22},currentArena:{radius:44,seed:1},grasslandGpuKey:'',grasslandChunks:[],duelSceneryBuffer:null,duelSceneryCount:0,renderStats:{staticBuilds:0},buffer:{},bindMeshBuffer(){},packMesh:items=>[new Float32Array(items.reduce((n,f)=>n+(f.v.length-2)*3*7,0))],gl:{createBuffer:()=>({id:++meshes}),deleteBuffer:()=>deleted++,bufferData:(t,v)=>uploads.push(v.length),drawArrays:(t,start,count)=>draws.push(count)},Float32Array});
 vm.runInContext(html.slice(html.indexOf('function groundMesh('),html.indexOf('function camera()')),c);
 for(const radius of [22,44,88,176])assert.equal(c.groundMesh(radius).length/7,570);
 c.drawCachedGrasslands();c.drawCachedGrasslands();assert.equal(uploads.length,1);assert.equal(c.renderStats.staticBuilds,1);c.currentArena.seed=2;c.drawCachedGrasslands();assert.equal(uploads.length,1);c.currentArena.radius=88;c.drawCachedGrasslands();assert.equal(uploads.length,2);assert.equal(deleted,1);c.drawCachedDuel();c.drawCachedDuel();assert.equal(uploads.length,3);assert.ok(draws.every(n=>n===570));
});
test('Creature Map browser asset parses',()=>{new vm.Script(readFileSync(new URL('./public/creature-map.js',import.meta.url),'utf8'))});

test('map fight label follows selection and Bach Bex and Frang Frex are independently enabled',()=>{const source=readFileSync(new URL('./public/creature-map.js',import.meta.url),'utf8'),elements=new Map(),selection={dataset:{mapCreature:"Bach Bex"},setAttribute(k,v){this[k]=v}},context=vm.createContext({$:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id)},mapOpponent:4,isDev:false,playerProfile:{},creatureKey:i=>i===6?'jersey':i===5?'sang':'sach',mapDescriptions:{'Bach Bex':'Ready','Frang Frex':'Unlock later'},document:{querySelectorAll:()=>[selection]}});vm.runInContext(source.slice(source.indexOf('function selectMapCreature('),source.indexOf('function openCreatureFight(')),context);for(const [name,boss,enabled] of [['Bach Bex',false,true],['Frang Frex',false,true],['Reddy Rex',false,false],['Jersey Devil',true,false]]){context.selectMapCreature(name,boss);assert.equal(elements.get('fightMapCreature').textContent,'Fight '+name);assert.equal(elements.get('fightMapCreature').disabled,!enabled)}});
