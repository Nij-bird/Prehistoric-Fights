import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {D,actor,move,attack,ability} from './game.js';
const scrypt=promisify(scryptCallback),data=process.env.DATA_DIR||'./data';mkdirSync(data,{recursive:true});
const db=new DatabaseSync(data+'/accounts.sqlite');db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY,name TEXT NOT NULL,expires INTEGER NOT NULL)');
const rooms=new Map(),membership=new Map(),streams=new Map(),limits=new Map();const hash=t=>createHash('sha256').update(t).digest('hex');
const blank=()=>({x:0,z:0,dash:false,attack:false,ability:false});
function emit(name,event){for(let res of streams.get(name)||[]){if(res.writableLength>200000){res.destroy();continue}res.write('data: '+JSON.stringify(event)+'\n\n')}}
function snapshot(r){return {type:'match',code:r.code,phase:r.phase,winner:r.winner,players:r.players.map(p=>({name:p.name,...p.a,d:undefined}))}}
function broadcast(r){let s=snapshot(r);r.players.forEach(p=>emit(p.name,s))}
function leave(name){let code=membership.get(name),r=rooms.get(code);if(!r)return;membership.delete(name);r.players.forEach(p=>{membership.delete(p.name);emit(p.name,{type:'left',message:'Room closed. Create or join another room.'})});rooms.delete(code)}
function limited(key,max,period=60000){let now=Date.now(),b=limits.get(key);if(!b||now>b.until){b={n:0,until:now+period};limits.set(key,b)}return ++b.n>max}
function fail(message,status=400){throw Object.assign(Error(message),{status})}
const server=http.createServer(async(req,res)=>{try{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
 const path=new URL(req.url,'http://localhost').pathname;
 const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(path==='/health'){res.end('ok');return}
 if(req.method==='GET'&&path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(readFileSync(new URL('./public/index.html',import.meta.url)));return}
 if(!path.startsWith('/api/'))fail('Not found',404);
 const token=req.headers.cookie?.match(/(?:^|; )session=([a-f0-9]{64})/)?.[1];const user=token?db.prepare('SELECT name FROM sessions WHERE token=? AND expires>?').get(hash(token),Date.now()):null;
 if(req.method==='GET'&&path==='/api/me'){json({name:user?.name||null});return}
 if(req.method==='GET'&&path==='/api/events'){
  if(!user)fail('Log in first',401);let set=streams.get(user.name)||new Set();if(set.size>=3)fail('Too many open game tabs',429);
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(': connected\n\n');set.add(res);streams.set(user.name,set);
  const room=rooms.get(membership.get(user.name));if(room)res.write('data: '+JSON.stringify(snapshot(room))+'\n\n');
  const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);req.on('close',()=>{clearInterval(heartbeat);set.delete(res);if(!set.size)streams.delete(user.name)});return;
 }
 if(req.method!=='POST')fail('Method not allowed',405);
 // All state-changing requests require this origin and JSON; no cross-origin CORS.
 if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail('Invalid origin',403);
 if(!req.headers['content-type']?.startsWith('application/json'))fail('JSON required',415);
 const ip=req.socket.remoteAddress||'unknown';if(limited('all:'+ip,1500))fail('Slow down',429);
 let body='';for await(let chunk of req){body+=chunk;if(body.length>4096)fail('Request too large',413)}let b;try{b=JSON.parse(body||'{}')}catch{fail('Invalid JSON')}
 if(path==='/api/register'||path==='/api/login'){
  if(limited('auth:'+ip,12)||limited('name:'+String(b.name).toLowerCase(),12))fail('Too many attempts. Try again in a minute.',429);
  const name=String(b.name||'').toLowerCase(),password=b.password;
  if(!/^[a-z0-9_]{3,20}$/.test(name)||typeof password!=='string'||password.length<10||password.length>128)fail('Use a 3–20 character username (letters, numbers, underscore) and a 10–128 character password.');
  const record=db.prepare('SELECT * FROM users WHERE name=?').get(name);
  if(path==='/api/register'){
   if(record)fail('Username unavailable',409);const salt=randomBytes(16).toString('hex'),key=await scrypt(password,salt,64);
   try{db.prepare('INSERT INTO users VALUES (?,?,?)').run(name,salt,key.toString('hex'))}catch{fail('Username unavailable',409)}
  }else{const key=await scrypt(password,record?.salt||'dummy-salt-for-timing',64);if(!record||!timingSafeEqual(key,Buffer.from(record.hash,'hex')))fail('Incorrect username or password',401)}
  const session=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(session),name,Date.now()+7*86400000);
  res.setHeader('Set-Cookie',`session=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.NODE_ENV==='production'?'; Secure':''}`);json({name});return;
 }
 if(!user)fail('Log in first',401);
 if(path==='/api/logout'){leave(user.name);if(token)db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');for(let stream of streams.get(user.name)||[])stream.end();json({ok:true});return}
 if(path==='/api/leave'){leave(user.name);json({ok:true});return}
 if(path==='/api/create'||path==='/api/join'){
  if(!Number.isInteger(b.fighter)||!D[b.fighter])fail('Choose a fighter');if(membership.has(user.name))fail('Leave your current room first');
  let r;if(path==='/api/create'){if(rooms.size>=100)fail('Server full',503);let code;do{code=randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(code));r={code,players:[],phase:'waiting',created:Date.now()};rooms.set(code,r)}else{r=rooms.get(String(b.code||'').toUpperCase());if(!r||r.players.length!==1||r.phase!=='waiting')fail('Room unavailable')}
  let index=r.players.length;r.players.push({name:user.name,a:actor(b.fighter,index?6:-6),input:blank(),last:Date.now()});membership.set(user.name,r.code);if(r.players.length===2)r.phase='playing';broadcast(r);json({code:r.code});return;
 }
 if(path==='/api/input'){
  const r=rooms.get(membership.get(user.name)),p=r?.players.find(p=>p.name===user.name);if(!p)fail('Join a room first');
  p.last=Date.now();p.input={x:Math.max(-1,Math.min(1,Number(b.x)||0)),z:Math.max(-1,Math.min(1,Number(b.z)||0)),dash:b.dash===true,attack:b.attack===true,ability:p.input.ability||b.ability===true};json({ok:true});return;
 }
 fail('Not found',404);
 }catch(e){if(!res.headersSent){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.status?e.message:'Server error'}))}else res.end()}});
let previous=performance.now();setInterval(()=>{
 const now=performance.now(),dt=Math.min((now-previous)/1000,.1);previous=now;
 for(let r of rooms.values()){
  if(Date.now()-r.created>1800000||r.players.some(p=>Date.now()-p.last>30000)){r.players.forEach(p=>emit(p.name,{type:'left',message:'Room ended after inactivity.'}));r.players.forEach(p=>membership.delete(p.name));rooms.delete(r.code);continue}
  if(r.phase==='playing'){
   for(let p of r.players){let a=p.a;a.cd=Math.max(0,a.cd-dt);a.buff=Math.max(0,a.buff-dt);a.swing=Math.max(0,a.swing-dt);a.hurt=Math.max(0,a.hurt-dt);let k=Date.now()-p.last>500?blank():p.input;move(a,k.x,k.z,dt,k.dash);if(k.ability){ability(a);p.input.ability=false}}
   const [a,b]=r.players.map(p=>p.a),dist=Math.hypot(a.x-b.x,a.z-b.z);if(dist<2.15&&dist>.0001){let dx=(a.x-b.x)/dist*(2.15-dist)/2,dz=(a.z-b.z)/dist*(2.15-dist)/2;a.x+=dx;a.z+=dz;b.x-=dx;b.z-=dz}
   for(let i=0;i<2;i++)if(r.players[i].input.attack&&Date.now()-r.players[i].last<500)attack(r.players[i].a,r.players[1-i].a);
   if(a.hp<=0||b.hp<=0){r.phase='finished';r.winner=a.hp<=0&&b.hp<=0?null:r.players[a.hp>0?0:1].name}
  }
  broadcast(r);
 }
},50);
setInterval(()=>{for(let [key,v] of limits)if(Date.now()>v.until)limits.delete(key);db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now())},60000).unref();
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Prehistoric Fights listening'));
