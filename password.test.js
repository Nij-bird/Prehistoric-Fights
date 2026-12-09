import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';
test('password changes require current password, preserve profile and revoke other sessions',async()=>{
const dir=mkdtempSync(tmpdir()+'/pf-password-test-'),port=35000+Math.floor(Math.random()*500),base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.js'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:String(port),DATA_DIR:dir,DATABASE_URL:'',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});let log='';server.stderr.on('data',b=>log+=b);
try{let up=false;for(let i=0;i<80;i++){try{await fetch(base+'/health');up=true;break}catch{await new Promise(r=>setTimeout(r,30))}}assert.ok(up,log);
async function api(path,cookie,data){let r=await fetch(base+'/api/'+path,{...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)}),headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})}});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
let current=await api('register',null,{name:'passwordtester',password:'OriginalPassword123'});await api('fighter',current.cookie,{fighter:2});let second=await api('login',null,{name:'passwordtester',password:'OriginalPassword123'});assert.equal((await api('me',second.cookie)).data.name,'passwordtester');
assert.equal((await api('password',null,{currentPassword:'OriginalPassword123',newPassword:'UpdatedPassword456'})).status,401);
assert.equal((await api('password',current.cookie,{currentPassword:'WrongPassword123',newPassword:'UpdatedPassword456'})).status,403);
assert.equal((await api('password',current.cookie,{currentPassword:'OriginalPassword123',newPassword:'short'})).status,400);
const controller=new AbortController(),eventResponse=await fetch(base+'/api/events',{headers:{Cookie:second.cookie},signal:controller.signal});const reader=eventResponse.body.getReader();await reader.read();
assert.equal((await api('password',current.cookie,{currentPassword:'OriginalPassword123',newPassword:'UpdatedPassword456'})).status,200);
let eventText='';for(let i=0;i<5&&!eventText.includes('session_revoked');i++){let chunk=await reader.read();if(chunk.done)break;eventText+=new TextDecoder().decode(chunk.value)}assert.match(eventText,/session_revoked/);controller.abort();
assert.equal((await api('me',second.cookie)).data.name,null);let me=await api('me',current.cookie);assert.equal(me.data.name,'passwordtester');assert.equal(me.data.stats.fighter,2);assert.equal(me.data.stats.rating,1000);
assert.equal((await api('login',null,{name:'passwordtester',password:'OriginalPassword123'})).status,401);assert.equal((await api('login',null,{name:'passwordtester',password:'UpdatedPassword456'})).status,200);
}finally{server.kill();await new Promise(r=>server.once('exit',r));rmSync(dir,{recursive:true,force:true})}
});
