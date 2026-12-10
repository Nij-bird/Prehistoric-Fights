import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
test('lobby authentication, dev authorization and championship lifecycle',async()=>{
 const dir=mkdtempSync(tmpdir()+'/pf-lobby-test-'),port=32500+Math.floor(Math.random()*500),base='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['server.js'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:String(port),DATA_DIR:dir,DATABASE_URL:'',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});let log='';server.stderr.on('data',b=>log+=b);
 try{
  let ready=false;for(let i=0;i<80;i++){try{await fetch(base+'/health');ready=true;break}catch{await new Promise(r=>setTimeout(r,30))}}assert.ok(ready,log);
  async function request(path,data,cookie){let res=await fetch(base+'/api/'+path,{...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)}),headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})}});return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]}}
  const user=await request('register',{name:'ordinary',password:'TemporaryPassword123'}),dev=await request('register',{name:'venku067',password:'TemporaryPassword456'});assert.equal(user.status,200);assert.equal(dev.status,200);const oldDev=await request('register',{name:'venku67',password:'TemporaryPassword789'});assert.equal((await request('dev',undefined,oldDev.cookie)).status,403);
  assert.equal((await request('dev')).status,401);
  assert.equal((await request('dev',undefined,user.cookie)).status,403);
  assert.equal((await request('dev/championships',{title:'Denied tournament',hours:24},user.cookie)).status,403);
  assert.equal((await request('me',undefined,user.cookie)).body.isDev,false);
  assert.equal((await request('me',undefined,dev.cookie)).body.isDev,true);
  assert.equal((await request('create',{fighter:0},user.cookie)).status,409);assert.equal((await request('fighter',{fighter:2},user.cookie)).body.stats.fighter,2);assert.equal((await request('fighter',{fighter:0},user.cookie)).status,200);assert.equal((await request('fighter',{fighter:2},user.cookie)).status,200);let room=await request('create',{fighter:0},user.cookie);assert.equal(room.status,200);assert.equal((await request('fighter',{fighter:3},user.cookie)).status,200);assert.equal((await request('room',undefined,user.cookie)).body.room.players[0].i,3);assert.equal((await request('me',undefined,user.cookie)).body.stats.rating,1000);await request('leave',{},user.cookie);assert.deepEqual((await request('championships',undefined,user.cookie)).body.championships,[]);
  assert.equal((await request('dev/championships',{title:'Opening championship',hours:24},dev.cookie)).status,200);
  const active=(await request('championships',undefined,user.cookie)).body.championships;assert.equal(active.length,1);assert.equal(active[0].title,'Opening championship');
  assert.equal((await request('dev/end',{id:active[0].id},user.cookie)).status,403);
  assert.equal((await request('dev/end',{id:active[0].id},dev.cookie)).status,200);
  assert.equal((await request('championships',undefined,user.cookie)).body.championships.length,0);
  assert.equal((await request('dev/championships',{title:'Bad duration',hours:-1},dev.cookie)).status,400);
  assert.equal((await request('fighter',{fighter:3},dev.cookie)).body.stats.fighter,3);const tankRoom=await request('create',{},dev.cookie);assert.equal(tankRoom.body.room.players[0].hp,1500);assert.equal('en' in tankRoom.body.room.players[0],false);assert.equal((await request('fighter',{fighter:5},dev.cookie)).status,400);await request('leave',{},dev.cookie);
  assert.equal((await request('register',{name:'ORDINARY',password:'TemporaryPassword789'})).status,409);
 }finally{server.kill();await new Promise(r=>server.once('exit',r));rmSync(dir,{recursive:true,force:true})}
});


