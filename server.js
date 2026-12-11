import {createCardRooms} from './card-rooms.js';
import {startDuelReview,recordBite,stepDuelReview,finishDuelReview} from './match-review.js';
import {verifyEncounter} from './encounter.js';
import {championshipConfig,nearestOpponent,spawnFfa,stepFfa} from './championship.js';
import http from 'node:http';
import {readRelease} from './release.js';
const GAME_RELEASE=readRelease();
const updateEvent=()=>JSON.stringify({type:'game_update',...GAME_RELEASE});
const htmlAttribute=value=>value.replaceAll('&','&amp;').replaceAll(String.fromCharCode(34),'&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
import {readFileSync} from 'node:fs';
import {openStore,RATING_RULE} from './storage.js';
import {randomUUID,randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {D,actor,move,attack,ability,dash,tickCombat,faceOpponent,cancelBite} from './game.js';
const scrypt=promisify(scryptCallback),db=await openStore();
const sessionCache=new Map();
const lobbyChat=[];
const REACTIONS=new Set(['💩','🥀','🥸','😋']);
function emitRoomEvent(room,event){const data='data: '+JSON.stringify({...event,code:room.code})+'\n\n';for(const p of room.players)emit(p.name,{...event,code:room.code});for(const res of room.watchers||[]){if(res.destroyed||res.writableEnded||res.writableLength>200000){res.destroy();continue}res.write(data)}}
function publishLobbyMessage(profile,message){
 const entry={id:randomUUID(),name:profile.name,rating:profile.rating,...message};
 lobbyChat.push(entry);
 if(lobbyChat.length>60)lobbyChat.shift();
 for(const name of streams.keys())emit(name,{type:'lobby_chat',entry});
}
const rooms=new Map(),membership=new Map(),streams=new Map(),watchStreams=new Map(),limits=new Map();const hash=t=>createHash('sha256').update(t).digest('hex');
const blank=()=>({x:0,z:0,dash:false,ability:false});
function emit(name,event){for(let res of streams.get(name)||[]){if(res.writableLength>200000){res.destroy();continue}res.write('data: '+JSON.stringify(event)+'\n\n')}}
function snapshot(r){return {type:'match',id:r.id,code:r.code,host:r.host,phase:r.phase,winner:r.winner,statsStatus:r.statsStatus,mode:r.mode||'duel',arena:r.arena||null,playerLimit:r.mode==='ffa'?r.arena.playerLimit:2,championshipId:r.championshipId||null,championshipTitle:r.championshipTitle||null,rewards:r.rewardSummary||[],rewardStatus:r.rewardStatus||null,players:r.players.map(p=>({name:p.name,...p.a,d:undefined}))}}
function writeSnapshot(stream,data){if(stream.destroyed||stream.writableEnded)return;if(stream.writableLength>200000){stream.destroy();return}if(stream.writableLength>64000){stream.pendingSnapshot=data;if(!stream.snapshotDrain){stream.snapshotDrain=true;stream.once('drain',()=>{stream.snapshotDrain=false;const latest=stream.pendingSnapshot;stream.pendingSnapshot=null;if(latest)writeSnapshot(stream,latest)})}return}stream.write(data)}
function broadcast(r){const state=snapshot(r),serialized=JSON.stringify(state);if(r.lastBroadcast===serialized)return;r.lastBroadcast=serialized;const playerData='data: '+serialized+'\n\n',viewerData='data: '+JSON.stringify({...state,type:'spectate'})+'\n\n';for(const p of r.players)if(!p.left)for(const stream of streams.get(p.name)||[])writeSnapshot(stream,playerData);for(const stream of r.watchers||[])writeSnapshot(stream,viewerData)}
function endWatching(r,message){for(const res of r.watchers||[]){if(res.destroyed||res.writableEnded)continue;res.write('data: '+JSON.stringify({type:'spectate_ended',message})+'\n\n');res.end()}}
function liveBrief(r){return {id:r.id,code:r.code,mode:r.mode||'duel',phase:r.phase,arena:r.arena||null,playerLimit:r.mode==='ffa'?r.arena.playerLimit:2,championshipId:r.championshipId||null,championshipTitle:r.championshipTitle||null,viewers:r.watchers?.size||0,players:r.players.map(p=>({name:p.name,fighter:p.a.i}))}}

function ensureFfaRoom(c){if(c?.config?.mode!=='ffa')return null;let room=[...rooms.values()].find(r=>r.mode==='ffa'&&r.championshipId===c.id);if(room)return room;let code;do{code=randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(code));room={id:randomUUID(),code,host:c.created_by,mode:'ffa',arena:c.config,championshipId:c.id,championshipTitle:c.title,expires:Number(c.ends),phase:'waiting',players:[],created:Date.now()};rooms.set(code,room);return room}
async function championshipListings(){return (await db.championships()).map(c=>({...c,room:c.config?.mode==='ffa'?liveBrief(ensureFfaRoom(c)):null}))}
function closeFfaRoom(r,message){for(const p of r.players){if(membership.get(p.name)===r.code)membership.delete(p.name);if(!p.left)emit(p.name,{type:'left',message})}endWatching(r,message);rooms.delete(r.code)}
async function startFfa(r){if(r?.ending)fail('The championship is ending.',409);if(!r||r.mode!=='ffa')fail('Championship unavailable',404);if(r.phase==='playing')fail('The championship is already running.',409);if(r.players.filter(p=>!p.left).length<2)fail('Wait for at least two players.',409);if(r.expires<=Date.now())fail('This championship ended.',409);const members=r.players.filter(p=>!p.left),profiles=await Promise.all(members.map(p=>db.stats(p.name)));if(rooms.get(r.code)!==r||r.phase==='playing'||r.players.filter(p=>!p.left).length!==members.length||members.some(p=>!r.players.includes(p)))fail('Players changed. Try again.',409);r.players=members;r.id=randomUUID();r.eliminated=[];r.rewardSummary=[];r.rewardStatus=null;r.players.forEach((p,i)=>{p.a={...spawnFfa(profiles[i].fighter,i,members.length,r.arena),name:p.name};p.input=blank();p.last=Date.now();delete p.biteStartedAt});r.phase='playing';r.winner=undefined;r.statsStatus='unranked';broadcast(r)}
async function joinFfa(user,c,json){const r=ensureFfaRoom(c);if(!r)fail('This championship does not have an FFA arena.',409);if(membership.get(user.name)===r.code){json({code:r.code,room:snapshot(r)});return}if(r.ending||r.phase!=='waiting'||r.arena.playerLimit!==null&&r.players.length>=r.arena.playerLimit){json({error:r.phase==='waiting'?'Championship is full.':'This championship has already started.',watchCode:r.code},409);return}const profile=await db.stats(user.name);if(!Number.isInteger(profile?.fighter)||!D[profile.fighter])fail('Choose your fighter first.',409);if(membership.has(user.name))fail('Leave your current room first.',409);if(rooms.get(r.code)!==r||r.ending||r.phase!=='waiting'||r.arena.playerLimit!==null&&r.players.length>=r.arena.playerLimit){json({error:'Championship is full or has started.',watchCode:r.code},409);return}r.hadPlayers=true;r.players.push({name:user.name,a:{...spawnFfa(profile.fighter,r.players.length,r.players.length+1,r.arena),name:user.name},input:blank(),last:Date.now()});membership.set(user.name,r.code);broadcast(r);json({code:r.code,room:snapshot(r)})}
async function endFfa(room,message){if(room.ending)return;room.ending=true;try{await db.endChampionship(room.championshipId);closeFfaRoom(room,message);for(const name of streams.keys())emit(name,{type:'championships_changed'})}catch(error){room.ending=false;throw error}}
async function leave(name){const code=membership.get(name),r=rooms.get(code);if(!r)return;if(r.mode==='ffa'){membership.delete(name);const p=r.players.find(p=>p.name===name);if(p){if(r.phase==='playing'){p.left=true;p.a.hp=0;p.input=blank()}else r.players=r.players.filter(p=>p.name!==name)}emit(name,{type:'left',message:'You left the championship.'});const remaining=r.players.filter(p=>!p.left&&membership.get(p.name)===r.code);if(!remaining.length){await endFfa(r,'The championship ended because all players left.');return}if(r.host===name){r.host=remaining[0].name;emitRoomEvent(r,{type:'host_changed',host:r.host})}broadcast(r);return}if(r.phase==='waiting'&&r.host!==name){membership.delete(name);r.players=r.players.filter(p=>p.name!==name);emit(name,{type:'left',message:'You left the room.'});broadcast(r);return}membership.delete(name);r.players.forEach(p=>{membership.delete(p.name);emit(p.name,{type:'left',message:'Room closed. Create or join another room.'})});endWatching(r,'The room was closed.');rooms.delete(code)}
function limited(key,max,period=60000){let now=Date.now(),b=limits.get(key);if(!b||now>b.until){b={n:0,until:now+period};limits.set(key,b)}return ++b.n>max}
function fail(message,status=400){throw Object.assign(Error(message),{status})}
const cardRooms = createCardRooms();
const canPlayCardBeta = user => user?.name === 'venku067' || user?.name === 'shadowmanish';
const server=http.createServer(async(req,res)=>{try{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
 const path=new URL(req.url,'http://localhost').pathname;
 const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(req.method==='GET'&&path==='/api/update'){json(GAME_RELEASE);return}
 if(path==='/health'){res.end('ok');return}
 if(req.method==='GET'&&path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(readFileSync(new URL('./public/index.html',import.meta.url),'utf8').replace('</head>','<meta name="game-build" content="'+htmlAttribute(GAME_RELEASE.id)+'"></head>'));return}
 const cardAsset=['/card-beta.js','/card-rules.js'].includes(path)||/^\/card-portraits\/(?:rahul|reddy|yaan|milan)(?:-hd)?\.jpg$/.test(path);
 if(req.method==='GET'&&['/creature-map.js','/creature-map.css','/qol.js','/qol.css'].includes(path)){res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');res.setHeader('Cache-Control','no-cache');res.end(readFileSync(new URL('./public'+path,import.meta.url),'utf8'));return}
 if(!path.startsWith('/api/')&&!cardAsset)fail('Not found',404);
 const token=req.headers.cookie?.match(/(?:^|; )session=([a-f0-9]{64})/)?.[1];let user=null;if(token){const key=hash(token),cached=sessionCache.get(key);if(cached&&cached.until>Date.now())user=cached.user;else{user=await db.prepare('SELECT name,expires FROM sessions WHERE token=? AND expires>?').get(key,Date.now());if(user)sessionCache.set(key,{user,until:Math.min(Number(user.expires),Date.now()+30000)})}}
 if(cardAsset){
  if(req.method!=='GET')fail('Not found',404);
  if(!user)fail('Log in first',401);
  if(!canPlayCardBeta(user))fail('Card Game is in progress.',403);
  const content=readFileSync(new URL('./public'+path,import.meta.url));
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript; charset=utf-8':'image/jpeg');
  res.setHeader('Cache-Control','private, no-store');
  res.end(content);
  return;
 }
 const cardRoomRoute=path==='/api/card-room';
 if(cardRoomRoute){
  if(!user)fail('Log in first',401);
  if(!canPlayCardBeta(user))fail('Card Game is in progress.',403);
  if(req.method==='GET'){json(cardRooms.handle(user.name,null,fail));return}
 }
 if(req.method==='GET'&&path==='/api/leaderboard'){if(!user)fail('Log in first',401);json({players:await db.topRatings()});return}
 if(req.method==='GET'&&path==='/api/me'){json({ratingRule:RATING_RULE,name:user?.name||null,stats:user?await db.stats(user.name):null,accountNotice:user?await db.pendingAccountNotice(user.name):null,isDev:user?.name==='venku067',canPlayCardBeta:canPlayCardBeta(user)});return}
 if(req.method==='GET'&&path==='/api/room'){if(!user)fail('Log in first',401);const room=rooms.get(membership.get(user.name));json({room:room?snapshot(room):null});return}
 if(req.method==='GET'&&path==='/api/championships'){if(!user)fail('Log in first',401);json({championships:await championshipListings()});return}
 if(req.method==='GET'&&path==='/api/live'){if(!user)fail('Log in first',401);await championshipListings();const games=[...rooms.values()].filter(r=>r.phase==='playing'||r.mode==='ffa').map(liveBrief),championships=(await db.championships()).map(c=>({id:c.id,title:c.title,games:games.filter(g=>g.championshipId===c.id)}));json({games,championships});return}
 if(req.method==='GET'&&path==='/api/watch-status'){
  if(!user)fail('Log in first',401);
  const code=new URL(req.url,'http://localhost').searchParams.get('code');
  const room=rooms.get(code);
  json({available:!!room&&(room.mode==='ffa'||room.phase!=='waiting'||room.players.length===2)});return;
 }
 if(req.method==='GET'&&path==='/api/watch'){
  if(!user)fail('Log in first',401);const own=rooms.get(membership.get(user.name));if(own?.phase==='playing')fail('Finish or leave your match before watching another.',409);const r=rooms.get(new URL(req.url,'http://localhost').searchParams.get('code')?.toUpperCase());if(!r||(r.mode!=='ffa'&&r.phase==='waiting'&&r.players.length<2))fail('That game is no longer live.',404);let set=watchStreams.get(user.name)||new Set();if(set.size>=2)fail('Close another watching tab first.',429);
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.sessionHash=hash(token);res.viewerName=user.name;set.add(res);watchStreams.set(user.name,set);r.watchers??=new Set();const alreadyWatching=[...r.watchers].some(stream=>stream.viewerName===user.name&&!stream.destroyed);r.watchers.add(res);res.on('error',()=>res.destroy());res.write('data: '+updateEvent()+'\n\n');res.write('data: '+JSON.stringify({...snapshot(r),type:'spectate'})+'\n\n');if(!alreadyWatching)emitRoomEvent(r,{type:'viewer_joined',name:user.name,isDev:user.name==='venku067'});const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);res.on('close',()=>{clearInterval(heartbeat);r.watchers.delete(res);set.delete(res);if(!set.size)watchStreams.delete(user.name)});return;
 }
 if(req.method==='GET'&&path==='/api/update-ideas/inbox'){
  if(!user)fail('Log in first',401);
  if(user.name!=='venku067')fail('Developer access only',403);
  const offset=Number(new URL(req.url,'http://localhost').searchParams.get('offset')??0);
  if(!Number.isSafeInteger(offset)||offset<0)fail('Invalid inbox page');
  const ideas=await db.updateIdeas(offset);
  json({ideas:ideas.slice(0,50),hasMore:ideas.length>50});return;
 }
 if(req.method==='GET'&&path==='/api/dev'){if(!user)fail('Log in first',401);if(user.name!=='venku067')fail('Developer access only',403);json({championships:await championshipListings(),rooms:rooms.size});return}
 if(req.method==='GET'&&path==='/api/events'){
  if(!user)fail('Log in first',401);let set=streams.get(user.name)||new Set();if(set.size>=3)fail('Too many open game tabs',429);
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(': connected\n\n');res.write('data: '+updateEvent()+'\n\n');res.sessionHash=hash(token);set.add(res);streams.set(user.name,set);
  res.write('data: '+JSON.stringify({type:'lobby_chat_history',entries:lobbyChat})+'\n\n');
  const pendingNotice=await db.pendingAccountNotice(user.name);if(pendingNotice)emit(user.name,{type:'account_notice',notice:pendingNotice});
  const room=rooms.get(membership.get(user.name));if(room)res.write('data: '+JSON.stringify(snapshot(room))+'\n\n');
  const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);res.on('close',()=>{clearInterval(heartbeat);set.delete(res);if(!set.size)streams.delete(user.name)});return;
 }
 if(req.method!=='POST')fail('Method not allowed',405);
 // All state-changing requests require this origin and JSON; no cross-origin CORS.
 if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail('Invalid origin',403);
 if(!req.headers['content-type']?.startsWith('application/json'))fail('JSON required',415);
 const ip=req.socket.remoteAddress||'unknown';if(path==='/api/input'&&user){if(limited('input:'+user.name,2400))fail('Too many movement updates',429)}else if(limited('all:'+ip,1500))fail('Slow down',429);
 let body='';for await(let chunk of req){body+=chunk;if(body.length>((path==='/api/creature/claim'||path==='/api/cpu/claim')?8000000:4096))fail('Request too large',413)}let b;try{b=JSON.parse(body||'{}')}catch{fail('Invalid JSON')}if(!b||typeof b!=='object'||Array.isArray(b))fail('Invalid request');
 if(path==='/api/register'||path==='/api/login'){
  if(limited('auth:'+ip,12)||limited('name:'+String(b.name).toLowerCase(),12))fail('Too many attempts. Try again in a minute.',429);
  const name=String(b.name||'').toLowerCase(),password=b.password;
  if(!/^[a-z0-9_]{3,20}$/.test(name)||typeof password!=='string'||password.length<10||password.length>128)fail('Use a 3–20 character username (letters, numbers, underscore) and a 10–128 character password.');
  const record=await db.prepare('SELECT * FROM users WHERE name=?').get(name);let authenticatedHash=record?.hash;
  if(path==='/api/register'){
   if(record)fail('Username unavailable',409);const salt=randomBytes(16).toString('hex'),key=await scrypt(password,salt,64);
   try{await db.prepare('INSERT INTO users (name,salt,hash) VALUES (?,?,?)').run(name,salt,key.toString('hex'))}catch(e){if(e.code==='23505'||e.code==='ERR_SQLITE_ERROR'&&e.message.includes('UNIQUE'))fail('Username unavailable',409);throw e}authenticatedHash=key.toString('hex');
  }else{const key=await scrypt(password,record?.salt||'dummy-salt-for-timing',64);if(!record||!timingSafeEqual(key,Buffer.from(record.hash,'hex')))fail('Incorrect username or password',401)}
  const session=randomBytes(32).toString('hex');if(!await db.createSession(name,authenticatedHash,hash(session),Date.now()+7*86400000))fail('Credentials changed. Log in again.',401);
  res.setHeader('Set-Cookie',`session=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.NODE_ENV==='production'?'; Secure':''}`);json({name});return;
 }
 if(!user)fail('Log in first',401);
 if(cardRoomRoute){json(cardRooms.handle(user.name,b,fail));return}
 if(path==='/api/account-notice/ack'){if(typeof b.id!=='string'||!await db.acknowledgeAccountNotice(user.name,b.id))fail('Notice unavailable.',404);json({ok:true,notice:await db.pendingAccountNotice(user.name)});return}
 if(path==='/api/creature/dev-toggle'){if(user.name!=='venku067')fail('Developer access required.',403);if(!Number.isInteger(b.fighter)||!D[b.fighter])fail('Choose an implemented creature.',400);const room=rooms.get(membership.get(user.name));if(room?.phase==='playing')fail('Finish your match before changing dev access.',409);const enabled=await db.toggleDevFighter(user.name,b.fighter),stats=await db.stats(user.name);if(room?.phase==='waiting'){const p=room.players.find(p=>p.name===user.name);if(p){p.a=actor(stats.fighter??0,0);broadcast(room)}}emit(user.name,{type:'profile',stats});json({enabled,stats});return}
 if(path==='/api/creature/start'||path==='/api/cpu/start'){if(limited('encounter-start:'+user.name,15))fail('Try again in a moment.',429);if(membership.has(user.name)&&rooms.get(membership.get(user.name))?.phase==='playing')fail('Finish your online match first.',409);const profile=await db.stats(user.name);if(!Number.isInteger(profile?.fighter)||!D[profile.fighter])fail('Choose a fighter first.',409);const id=randomUUID(),seed=randomBytes(4).readUInt32LE(0)&0x7fffffff;const cpu=path==='/api/cpu/start';if(!cpu&&b.creature!==undefined&&!['sach','sang','jersey'].includes(b.creature))fail('Choose an available Creature Map encounter.',400);const opponent=cpu?b.opponent:(b.creature==='jersey'?6:b.creature==='sang'?5:4),difficulty=cpu?b.difficulty:opponent===6?5:4;if(!Number.isInteger(opponent)||!D[opponent]||!Number.isInteger(difficulty)||difficulty<1||difficulty>(cpu?3:5))fail('Choose a valid CPU fighter and difficulty.',400);if(cpu&&opponent>=4&&!profile[opponent===6?'jersey_unlocked':opponent===5?'sang_unlocked':'sach_unlocked']&&!(user.name==='venku067'&&(profile.dev_mask&(1<<opponent))))fail('Unlock '+D[opponent].name+' before choosing it as a CPU opponent.',403);if(!cpu&&opponent===6&&user.name!=='venku067'&&(!profile.sach_defeated||!profile.sang_defeated))fail('Beat Bach Bex and Frang Frex to open the Jersey Devil boss fight.',403);await db.createEncounter(id,user.name,profile.fighter,seed,{kind:cpu?'cpu':'creature',opponent,difficulty});json({id,seed,rules:13,fighter:profile.fighter,opponent,difficulty,rewardEligible:cpu||!profile[opponent===6?'jersey_defeated':opponent===5?'sang_defeated':'sach_defeated']});return}
 if(path==='/api/creature/claim'||path==='/api/cpu/claim'){if(typeof b.id!=='string')fail('Encounter unavailable.',404);const encounter=await db.encounter(b.id,user.name);if(!encounter||encounter.kind!==(path==='/api/cpu/claim'?'cpu':'creature'))fail('Encounter unavailable.',404);if(!encounter.claimed){if(Date.now()-Number(encounter.started)>86400000)fail('This encounter expired. Fight again.',409);if(limited('encounter-claim:'+user.name,12))fail('Try again in a moment.',429);if(!await verifyEncounter(encounter.fighter,encounter.seed,b.trace,encounter.rules,{opponent:encounter.kind==='cpu'||encounter.rules>=5?encounter.opponent:undefined,difficulty:encounter.difficulty}))fail(encounter.kind==='cpu'?'Win the CPU battle to receive coins.':'A completed '+D[encounter.opponent>=5?encounter.opponent:4].name+' victory is required.',409)}const granted=await db.claimEncounter(b.id,user.name),stats=await db.stats(user.name);emit(user.name,{type:'profile',stats});json({granted,stats,rewards:{coins:encounter.kind==='cpu'?[5,25,125][encounter.difficulty-1]:encounter.opponent===6?250:100,sach_dna:encounter.kind==='cpu'||encounter.opponent>=5?0:100,sang_dna:encounter.kind!=='cpu'&&encounter.opponent===5?100:0,jersey_dna:encounter.kind!=='cpu'&&encounter.opponent===6?100:0}});return}
 if(path==='/api/creature/unlock'){if(!['sach','sang','jersey'].includes(b.creature))fail('Coming soon.',400);const result=await db.unlockCreature(user.name,b.creature);if(!result.unlocked)fail(b.creature==='jersey'?'You need 100% Jersey Devil DNA, 500 coins, and the permanent 1200 Elo achievement.':'You need 100% DNA and 250 coins to unlock this creature.',409);const stats=await db.stats(user.name);emit(user.name,{type:'profile',stats});json({...result,stats});return}
 if(path==='/api/championship/end'){
  const room=[...rooms.values()].find(r=>r.mode==='ffa'&&r.championshipId===b.id);
  if(!room)fail('Championship unavailable.',404);
  if(room.host!==user.name||membership.get(user.name)!==room.code)fail('Only the current championship host can end it.',403);
  await endFfa(room,'The host ended the championship.');json({ok:true});return;
 }
 if(path==='/api/championship/join'||path==='/api/championship/start'){
  const c=(await db.championships()).find(c=>c.id===b.id);if(!c)fail('Championship unavailable.',404);
  if(path.endsWith('/start')){if(user.name!==ensureFfaRoom(c)?.host&&user.name!=='venku067')fail('Only the host can start this championship.',403);await startFfa(ensureFfaRoom(c));json({ok:true});return}
  await joinFfa(user,c,json);return;
 }
 if(path==='/api/reaction'){
  const code=typeof b.code==='string'?b.code.toUpperCase():'',room=rooms.get(code);
  if(!room)fail('That room is no longer available.',404);
  const participant=membership.get(user.name)===room.code&&room.players.some(p=>p.name===user.name&&!p.left),viewer=[...room.watchers||[]].some(stream=>stream.viewerName===user.name&&!stream.destroyed&&!stream.writableEnded);
  if(!participant&&!viewer)fail('Join or tune into this room to react.',403);
  if(!REACTIONS.has(b.emoji))fail('Choose one of the four reactions.');
  if(limited('reaction:'+user.name,6,5000))fail('Give reactions a moment to catch up.',429);
  emitRoomEvent(room,{type:'reaction',emoji:b.emoji,name:user.name,isDev:user.name==='venku067'});json({ok:true},201);return;
 }
 if(path==='/api/lobby-chat'){
  const profile=await db.stats(user.name);
  if(!profile)fail('Log in first',401);
  let message;
  if(typeof b.championshipId==='string'){const c=(await db.championships()).find(c=>c.id===b.championshipId&&c.config?.mode==='ffa');if(!c)fail('Championship unavailable.',404);message={championshipId:c.id,championshipTitle:c.title};}else if(b.invite===true){
   const room=rooms.get(membership.get(user.name));
   if(!room||room.host!==user.name||room.phase!=='waiting')fail('Create a waiting room to share an invite.',409);
   message=room.mode==='ffa'?{championshipId:room.championshipId,championshipTitle:room.championshipTitle}:{code:room.code};
  }else{
   const text=typeof b.text==='string'?b.text.trim():'';
   if(!text||text.length>300)fail('Enter a message of 1–300 characters.');
   message={text};
  }
  if(limited('lobby-chat:'+user.name,8,10000))fail('Slow down for a few seconds.',429);
  publishLobbyMessage(profile,message);json({ok:true},201);return;
 }
 if(path==='/api/update-ideas'){
  const idea=typeof b.idea==='string'?b.idea.trim():'';
  if(!idea||idea.length>1000)fail('Enter an idea of 1–1,000 characters.');
  if(limited('update-idea:'+user.name,5,3600000))fail('Too many ideas sent. Try again later.',429);
  await db.addUpdateIdea(randomUUID(),user.name,idea);
  json({ok:true},201);return;
 }
 if(path==='/api/password'){
  if(limited('password:'+user.name,5))fail('Too many password-change attempts. Try again in a minute.',429);
  if(typeof b.currentPassword!=='string'||b.currentPassword.length<1||b.currentPassword.length>128||typeof b.newPassword!=='string'||b.newPassword.length<10||b.newPassword.length>128)fail('Enter your current password and a new password of 10–128 characters.');
  if(b.currentPassword===b.newPassword)fail('Choose a different new password.');
  const record=await db.prepare('SELECT salt,hash FROM users WHERE name=?').get(user.name);
  const key=await scrypt(b.currentPassword,record?.salt||'dummy-salt-for-timing',64);if(!record||!timingSafeEqual(key,Buffer.from(record.hash,'hex')))fail('Current password is incorrect',403);
  const salt=randomBytes(16).toString('hex'),newKey=await scrypt(b.newPassword,salt,64),currentSession=hash(token);
  if(!await db.changePassword(user.name,record.hash,salt,newKey.toString('hex'),currentSession))fail('Your password changed in another session. Log in again.',409);
  for(const [cacheKey,value] of sessionCache)if(value.user.name===user.name&&cacheKey!==currentSession)sessionCache.delete(cacheKey);
  for(const stream of [...streams.get(user.name)||[],...watchStreams.get(user.name)||[]])if(stream.sessionHash!==currentSession){stream.write('data: '+JSON.stringify({type:'session_revoked'})+'\n\n');stream.end()}
  json({ok:true});return;
 }
 if(path==='/api/fighter'){if(!Number.isInteger(b.fighter)||!D[b.fighter])fail('Choose a valid fighter');if(b.fighter>=4){const profile=await db.stats(user.name),key=b.fighter===6?'jersey':b.fighter===5?'sang':'sach';if(!profile[key+'_unlocked']&&!(user.name==='venku067'&&(profile.dev_mask&(1<<b.fighter))))fail('Unlock '+D[b.fighter].name+(b.fighter===6?' with 100% DNA, 500 coins, and the 1200 Elo achievement first.':' with 100% DNA and 250 coins first.'),403)}const room=rooms.get(membership.get(user.name));if(room?.phase==='playing')fail('Finish or leave your match before changing fighter.',409);await db.chooseFighter(user.name,b.fighter);if(room&&rooms.get(room.code)===room&&room.phase==='waiting'){const i=room.players.findIndex(p=>p.name===user.name);if(i>=0){room.players[i].a=actor(b.fighter,i?6:-6);broadcast(room)}}const stats=await db.stats(user.name);emit(user.name,{type:'profile',stats});json({stats});return}

 if(path.startsWith('/api/dev/')){
  if(user.name!=='venku067')fail('Developer access only',403);
  if(path==='/api/dev/championships'){const title=String(b.title||'').trim(),hours=Number(b.hours);if(title.length<3||title.length>70||!Number.isFinite(hours)||hours<1||hours>168)fail('Enter a title (3–70 characters) and a duration of 1–168 hours.');const id=randomUUID(),config=b.type===undefined?null:championshipConfig(b);await db.createChampionship(id,title,Date.now()+hours*3600000,user.name,config);if(config){const c=(await db.championships()).find(c=>c.id===id);ensureFfaRoom(c);if(b.sendChat===true)publishLobbyMessage(await db.stats(user.name),{championshipId:id,championshipTitle:title})}for(const name of streams.keys())emit(name,{type:'championships_changed'});json({ok:true,id});return}
  if(path==='/api/dev/end'){if(typeof b.id!=='string'||b.id.length>60)fail('Invalid championship');await db.endChampionship(b.id);for(const r of rooms.values())if(r.mode==='ffa'&&r.championshipId===b.id)closeFfaRoom(r,'The championship ended.');json({ok:true});return}
 }
 if(path==='/api/logout'){await leave(user.name);cardRooms.leave(user.name);if(token){await db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));sessionCache.delete(hash(token))}res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');for(let stream of [...streams.get(user.name)||[],...watchStreams.get(user.name)||[]])stream.end();json({ok:true});return}
 if(path==='/api/leave'){await leave(user.name);json({ok:true});return}
 if(path==='/api/room/championship'){const r=rooms.get(membership.get(user.name));if(!r)fail('Join a room first',404);if(r.host!==user.name)fail('Only the host can do that',403);if(r.phase==='playing')fail('Wait until the match finishes.',409);if(r.mode==='ffa')fail('FFA championships keep their own arena settings.',409);const c=b.id?(await db.championships()).find(c=>c.id===b.id):null;if(b.id&&!c)fail('Choose an active championship');if(c?.config?.mode==='ffa')fail('Join the FFA championship directly.',409);if(rooms.get(r.code)!==r||r.phase==='playing')fail('Room changed. Try again.',409);r.championshipId=c?.id||null;r.championshipTitle=c?.title||null;broadcast(r);json({room:snapshot(r)});return}
 if(path==='/api/room/start'){
  const room=rooms.get(membership.get(user.name));if(!room)fail('Join a room first',404);if(room.host!==user.name)fail('Only the host can do that',403);if(room.mode==='ffa'){await startFfa(room);json({room:snapshot(room)});return}if(room.phase==='playing')fail('The match is already running',409);
  if(room.players.length!==2)fail('Wait for a second player before starting',409);if(['saving','retrying'].includes(room.statsStatus))fail('Saving the previous result. Try again shortly.',409);
  if(room.championshipId&&!(await db.championships()).some(c=>c.id===room.championshipId))fail('That championship ended. Choose another event or a regular game.',409);const players=room.players.slice(),profiles=await Promise.all(players.map(p=>db.stats(p.name)));if(rooms.get(room.code)!==room||room.phase==='playing'||room.players.length!==2||room.players.some((p,i)=>p!==players[i]))fail('Room changed. Try again.',409);room.id=randomUUID();room.players.forEach((p,i)=>{p.a=actor(profiles[i].fighter,i?6:-6);p.input=blank();p.last=Date.now()});room.review=startDuelReview(room.players.map(p=>p.name));room.phase='playing';room.winner=undefined;room.statsStatus=undefined;
  broadcast(room);json({room:snapshot(room)});return;
 }
 if(path==='/api/create'||path==='/api/join'){
  const requestedRoom=path==='/api/join'?rooms.get(String(b.code||'').trim().toUpperCase()):null;
  if(path==='/api/join'&&!requestedRoom)fail('Room unavailable',404);if(requestedRoom?.mode==='ffa'){const c=(await db.championships()).find(c=>c.id===requestedRoom.championshipId);if(!c)fail('Championship unavailable.',404);await joinFfa(user,c,json);return}
  if(requestedRoom?.players.length>=2&&!requestedRoom.players.some(p=>p.name===user.name)){json({error:'Room is full.',watchCode:requestedRoom.code},409);return}
  const profile=await db.stats(user.name);if(!Number.isInteger(profile?.fighter)||!D[profile.fighter])fail('Choose your journey fighter first',409);b.fighter=profile.fighter;if(membership.has(user.name))fail('Leave your current room first');
  if(path==='/api/join'&&requestedRoom.players.length>=2){json({error:'Room is full.',watchCode:requestedRoom.code},409);return}
  let r;if(path==='/api/create'){if(rooms.size>=100)fail('Server full',503);let code;do{code=randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(code));r={id:randomUUID(),code,host:user.name,players:[],phase:'waiting',created:Date.now()};rooms.set(code,r)}else{r=requestedRoom;if(rooms.get(r.code)!==r||r.players.length!==1||r.phase!=='waiting')fail('Room unavailable')}
  let index=r.players.length;r.players.push({name:user.name,a:actor(b.fighter,index?6:-6),input:blank(),last:Date.now()});membership.set(user.name,r.code);broadcast(r);json({code:r.code,room:snapshot(r)});return;
 }
 if(path==='/api/input'){
  const r=rooms.get(membership.get(user.name)),p=r?.players.find(p=>p.name===user.name);if(!p)fail('Join a room first');
  p.last=Date.now();p.input={x:Math.max(-1,Math.min(1,Number(b.x)||0)),z:Math.max(-1,Math.min(1,Number(b.z)||0)),dash:p.input.dash||b.dash===true,dashX:p.input.dash?p.input.dashX:Math.max(-1,Math.min(1,Number(b.dashX??b.x)||0)),dashZ:p.input.dash?p.input.dashZ:Math.max(-1,Math.min(1,Number(b.dashZ??b.z)||0)),ability:p.input.ability||b.ability===true};
  // Use receipt times, never client-supplied durations, for hold/release timing.
  if(r.phase==='playing')for(const action of (Array.isArray(b.biteActions)?b.biteActions:[]).slice(0,4)){const other=r.mode==='ffa'?nearestOpponent(p.a,r.players.map(v=>v.a)):r.players.find(v=>v!==p)?.a;if(!other)break;if(action==='start'){const was=p.a.bite;attack(p.a,other,true);if(!was&&p.a.bite){p.biteStartedAt=performance.now();p.a.targetName=other.name;if(r.mode!=='ffa')recordBite(r.review,p.name)}}else if(action==='release'){if(p.a.bite&&p.biteStartedAt!==undefined)p.a.bite.elapsed=Math.max(0,(performance.now()-p.biteStartedAt)/1000);attack(p.a,other,false);delete p.biteStartedAt}else if(action==='cancel'){cancelBite(p.a);delete p.biteStartedAt}}
  json({ok:true});return;
 }
 fail('Not found',404);
 }catch(e){if(!res.headersSent){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.status?e.message:'Server error'}))}else res.end()}});
async function savePodium(r,attempt=0){const round=r.id,placements=r.placements||[],prizes=r.arena.prizes||[0,0,0];try{const awards=await db.awardPodium(round,placements,prizes);for(const award of awards)emit(award.name,{type:'profile',stats:await db.stats(award.name)});if(r.id!==round)return;r.rewardSummary=awards;r.rewardStatus='saved';broadcast(r)}catch{if(r.id!==round)return;r.rewardStatus='retrying';if(attempt<4)setTimeout(()=>{if(r.id===round)savePodium(r,attempt+1)},1000*(attempt+1));else r.rewardStatus='failed'}}
async function saveResult(r,attempt=0){try{await db.recordResult(r.id,r.players.map(p=>p.name),r.winner);const review=finishDuelReview(r.review);if(review){const created=await db.recordDuelReview(r.id,r.code,r.winner,review);if(created){for(const name of review.flagged)emit(name,{type:'account_notice',notice:await db.pendingAccountNotice(name)});emit('venku067',{type:'inbox_changed'});emit('venku067',{type:'review_alert',message:'1v1 inactivity report received. Check your Inbox.'})}}r.statsStatus='saved';for(let p of r.players)emit(p.name,{type:'profile',stats:await db.stats(p.name)});broadcast(r)}catch{r.statsStatus='retrying';if(attempt<4)setTimeout(()=>saveResult(r,attempt+1),2000*(attempt+1));else{r.statsStatus='failed';console.error('Match stats could not be saved.');broadcast(r)}}}
let previous=performance.now();setInterval(()=>{
 const now=performance.now(),dt=Math.min((now-previous)/1000,.1);previous=now;
 for(let r of rooms.values()){
  if(r.mode==='ffa'){
   if(r.ending)continue;if(r.hadPlayers&&!r.players.some(p=>!p.left&&membership.get(p.name)===r.code)){if(Date.now()>(r.nextEndRetry||0)){r.nextEndRetry=Date.now()+5000;endFfa(r,'The championship ended because all players left.').catch(()=>console.error('Could not close an empty championship.'))}continue}
   if(Date.now()>r.expires){closeFfaRoom(r,'The championship ended.');continue}
   if(r.phase==='playing'){for(const p of r.players)if(!p.left&&Date.now()-p.last>30000){leave(p.name).catch(()=>console.error('Could not close an inactive championship.'))}if(stepFfa(r,dt,now)){r.rewardSummary=(r.placements||[]).map((name,i)=>({name,coins:r.arena.prizes?.[i]||0,placement:i+1})).filter(p=>p.coins>0);r.rewardStatus='saving';savePodium(r)}}broadcast(r);continue;
  }
  if(r.players.some(p=>Date.now()-p.last>30000)){r.players.forEach(p=>emit(p.name,{type:'left',message:'Room ended after inactivity.'}));r.players.forEach(p=>membership.delete(p.name));endWatching(r,'Room ended after player inactivity.');rooms.delete(r.code);continue}
  if(r.phase==='playing'){
   const movements=new Map();
   for(let i=0;i<2;i++){let p=r.players[i],a=p.a;tickCombat(a,dt,r.players[1-i].a);if(a.bite&&p.biteStartedAt!==undefined)a.bite.elapsed=Math.max(0,(now-p.biteStartedAt)/1000);faceOpponent(a,r.players[1-i].a,dt);let k=Date.now()-p.last>1500?blank():p.input;if(k.dash)dash(a,k.dashX,k.dashZ);p.input.dash=false;const beforeX=a.x,beforeZ=a.z;move(a,k.x,k.z,dt,r.players[1-i].a);movements.set(p.name,Math.hypot(a.x-beforeX,a.z-beforeZ));if(k.ability){ability(a,false,r.players[1-i].a);p.input.ability=false}}
   stepDuelReview(r.review,dt,movements);
   const [a,b]=r.players.map(p=>p.a),dist=Math.hypot(a.x-b.x,a.z-b.z);if(!a.leap&&!b.leap&&!a.flight&&!b.flight&&dist<2.15&&dist>.0001){let dx=(a.x-b.x)/dist*(2.15-dist)/2,dz=(a.z-b.z)/dist*(2.15-dist)/2;a.x+=dx;a.z+=dz;b.x-=dx;b.z-=dz}
   for(let p of r.players)if(Date.now()-p.last>1500&&p.a.bite){cancelBite(p.a);delete p.biteStartedAt}
   if(a.hp<=0||b.hp<=0){r.phase='finished';let shareA=a.hp/a.d.hp,shareB=b.hp/b.d.hp;r.winner=Math.abs(shareA-shareB)<1e-9?null:r.players[shareA>shareB?0:1].name;r.statsStatus='saving';saveResult(r)}
  }
  broadcast(r);
 }
},50);
setInterval(()=>{for(let [key,v] of limits)if(Date.now()>v.until)limits.delete(key);for(let [key,v] of sessionCache)if(Date.now()>v.until)sessionCache.delete(key);db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()).catch(()=>console.error('Session cleanup temporarily unavailable'))},60000).unref();
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Prehistoric Fights listening'));








