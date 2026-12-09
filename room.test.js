import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';
test('untimed rooms wait for host and keep membership until explicit leave',async()=>{
const dir=mkdtempSync(tmpdir()+'/pf-room-test-'),port=34000+Math.floor(Math.random()*500),base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.js'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:String(port),DATA_DIR:dir,DATABASE_URL:'',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});let log='';server.stderr.on('data',b=>log+=b);
try{let up=false;for(let i=0;i<80;i++){try{await fetch(base+'/health');up=true;break}catch{await new Promise(r=>setTimeout(r,30))}}assert.ok(up,log);
async function api(path,cookie,data){let r=await fetch(base+'/api/'+path,{...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)}),headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})}});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
const h=await api('register',null,{name:'hostplayer',password:'TemporaryPassword123'}),g=await api('register',null,{name:'guestplayer',password:'TemporaryPassword456'});await api('fighter',h.cookie,{fighter:1});await api('fighter',g.cookie,{fighter:0});
let created=await api('create',h.cookie,{});assert.equal(created.status,200);assert.equal(created.data.room.host,'hostplayer');assert.equal(created.data.room.phase,'waiting');assert.equal((await api('room/start',h.cookie,{})).status,409);
assert.equal((await api('room/settings',h.cookie,{lengthSeconds:60})).status,404);
let joined=await api('join',g.cookie,{code:created.data.code});assert.equal(joined.data.room.phase,'waiting');assert.equal(joined.data.room.players.length,2);assert.equal('lengthSeconds' in joined.data.room,false);assert.equal(joined.data.room.players[0].i,1);assert.equal(joined.data.room.players[1].i,0);
assert.equal((await api('room/settings',g.cookie,{lengthSeconds:600})).status,404);assert.equal((await api('room/start',g.cookie,{})).status,403);await api('leave',g.cookie,{});assert.equal((await api('room',h.cookie)).data.room.players.length,1);assert.equal((await api('room',h.cookie)).data.room.host,'hostplayer');assert.equal((await api('join',g.cookie,{code:created.data.code})).status,200);
let kept=await api('room',h.cookie);assert.equal(kept.data.room.code,created.data.code);assert.equal(kept.data.room.players.length,2);
let started=await api('room/start',h.cookie,{});assert.equal(started.data.room.phase,'playing');assert.equal('endsAt' in started.data.room,false);assert.equal((await api('room/start',h.cookie,{})).status,409);assert.equal((await api('room/settings',h.cookie,{lengthSeconds:300})).status,404);
assert.equal((await api('room',g.cookie)).data.room.phase,'playing');assert.equal((await api('input',h.cookie,{x:0,z:0})).status,200);await api('leave',g.cookie,{});assert.equal((await api('room',h.cookie)).data.room,null);
}finally{server.kill();await new Promise(r=>server.once('exit',r));rmSync(dir,{recursive:true,force:true})}
});

