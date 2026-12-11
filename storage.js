import {mkdirSync} from 'node:fs';
export const RATING_RULE=Object.freeze({multiplier:20,cap:50,minRating:1});
// Accounts are private to the server; no public Data API tables are needed.
export async function openStore(){
 let query,close,transaction,kind;
 if(process.env.DATABASE_URL){
  const {Pool}=await import('pg');const url=new URL(process.env.DATABASE_URL);
  for(const key of ['sslmode','sslcert','sslkey','sslrootcert'])url.searchParams.delete(key);
  const pool=new Pool({connectionString:url.toString(),max:3,connectionTimeoutMillis:10000,idleTimeoutMillis:30000,ssl:{rejectUnauthorized:true,...(process.env.DATABASE_CA_CERT?{ca:process.env.DATABASE_CA_CERT.replaceAll('\\n','\n')}:{})}});
  pool.on('error',()=>console.error('Database connection interrupted; reconnecting on next request.'));
  const convert=sql=>{let n=0;return sql.replace(/\b(users|sessions|results|championships|update_ideas|creature_encounters|coin_rewards|game_migrations|account_notices)\b/g,'pf_private.$1').replaceAll('?',()=>'$'+(++n))};
  query=async(sql,args=[])=>{let r=await pool.query(convert(sql),args);return {rows:r.rows,changes:r.rowCount}};
  transaction=async fn=>{let c=await pool.connect();try{await c.query('BEGIN');let r=await fn(async(sql,args=[])=>{let r=await c.query(convert(sql),args);return {rows:r.rows,changes:r.rowCount}});await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}};
  await pool.query('CREATE SCHEMA IF NOT EXISTS pf_private');
  await pool.query('REVOKE ALL ON SCHEMA pf_private FROM PUBLIC');
  close=()=>pool.end();kind='postgres';
 }else{
  if(process.env.NODE_ENV==='production')throw Error('Set DATABASE_URL in Render Environment before deploying. Local storage is disabled in production.');
  const {DatabaseSync}=await import('node:sqlite');const dir=process.env.DATA_DIR||'./data';mkdirSync(dir,{recursive:true});const db=new DatabaseSync(dir+'/accounts.sqlite');db.exec('PRAGMA journal_mode=WAL');
  const sync=(sql,args=[])=>{let stmt=db.prepare(sql);return /^\s*SELECT/i.test(sql)?{rows:stmt.all(...args),changes:0}:{rows:[],changes:stmt.run(...args).changes}};
  query=async(sql,args)=>sync(sql,args);let queue=Promise.resolve();transaction=fn=>{let result=queue.then(async()=>{db.exec('BEGIN IMMEDIATE');try{let r=await fn(query);db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}});queue=result.catch(()=>{});return result};close=()=>db.close();kind='sqlite';
 }
 await query('CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL,wins INTEGER NOT NULL DEFAULT 0,losses INTEGER NOT NULL DEFAULT 0,draws INTEGER NOT NULL DEFAULT 0,rating INTEGER NOT NULL DEFAULT 1000)');
 // Safe migration for local accounts from the previous version.
 for(let column of ['wins','losses','draws','rating']){
  if(kind==='postgres')await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${column} INTEGER NOT NULL DEFAULT ${column==='rating'?1000:0}`);
  else{let {rows}=await query('SELECT * FROM users LIMIT 1');try{await query(`SELECT ${column} FROM users LIMIT 1`)}catch{await query(`ALTER TABLE users ADD COLUMN ${column} INTEGER NOT NULL DEFAULT ${column==='rating'?1000:0}`)}}
 }
 if(kind==='postgres')await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS fighter INTEGER');else{try{await query('SELECT fighter FROM users LIMIT 1')}catch{await query('ALTER TABLE users ADD COLUMN fighter INTEGER')}}
 for(const column of ['coins','sach_dna','sang_dna','sach_unlocked','sang_unlocked','dev_mask','sach_defeated','sang_defeated','jersey_dna','jersey_unlocked','jersey_defeated','achievement_1200']){if(kind==='postgres')await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${column} INTEGER NOT NULL DEFAULT 0`);else{try{await query(`SELECT ${column} FROM users LIMIT 1`)}catch{await query(`ALTER TABLE users ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`)}}}
 await query('CREATE TABLE IF NOT EXISTS creature_encounters (id TEXT PRIMARY KEY,name TEXT NOT NULL,fighter INTEGER NOT NULL,seed INTEGER NOT NULL,started BIGINT NOT NULL,claimed INTEGER NOT NULL DEFAULT 0)');
 if(kind==='postgres')await query('ALTER TABLE creature_encounters ADD COLUMN IF NOT EXISTS rules INTEGER NOT NULL DEFAULT 1');else{try{await query('SELECT rules FROM creature_encounters LIMIT 1')}catch{await query('ALTER TABLE creature_encounters ADD COLUMN rules INTEGER NOT NULL DEFAULT 1')}}
 for(const [column,type,value] of [['kind','TEXT',"'creature'"],['opponent','INTEGER','4'],['difficulty','INTEGER','1']]){if(kind==='postgres')await query(`ALTER TABLE creature_encounters ADD COLUMN IF NOT EXISTS ${column} ${type} NOT NULL DEFAULT ${value}`);else{try{await query(`SELECT ${column} FROM creature_encounters LIMIT 1`)}catch{await query(`ALTER TABLE creature_encounters ADD COLUMN ${column} ${type} NOT NULL DEFAULT ${value}`)}}}
 await query("UPDATE users SET sach_defeated=1 WHERE sach_defeated=0 AND name IN (SELECT name FROM creature_encounters WHERE claimed=1 AND kind='creature')");
 await query('CREATE TABLE IF NOT EXISTS coin_rewards (id TEXT PRIMARY KEY,name TEXT NOT NULL,coins INTEGER NOT NULL,placement INTEGER NOT NULL)');
 await query('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY,name TEXT NOT NULL,expires BIGINT NOT NULL)');
 await query('CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY,player1 TEXT NOT NULL,player2 TEXT NOT NULL,winner TEXT,finished BIGINT NOT NULL)');
 await query('CREATE TABLE IF NOT EXISTS championships (id TEXT PRIMARY KEY,title TEXT NOT NULL,starts BIGINT NOT NULL,ends BIGINT NOT NULL,created_by TEXT NOT NULL)');
 if(kind==='postgres')await query('ALTER TABLE championships ADD COLUMN IF NOT EXISTS config TEXT');else{try{await query('SELECT config FROM championships LIMIT 1')}catch{await query('ALTER TABLE championships ADD COLUMN config TEXT')}}
 await query('CREATE TABLE IF NOT EXISTS update_ideas (id TEXT PRIMARY KEY,sender TEXT NOT NULL,body TEXT NOT NULL,submitted BIGINT NOT NULL)');
 await query('CREATE TABLE IF NOT EXISTS account_notices (id TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL,acknowledged BIGINT NOT NULL DEFAULT 0,PRIMARY KEY(id,name))');
 await query('INSERT INTO account_notices (id,name,body,acknowledged) VALUES (?,?,?,0) ON CONFLICT(id,name) DO NOTHING',['v2-fair-play','shadowmanish','Your previous Elo was reported as 1670. All ratings have been reset to 1000 for V 2.0. Exploiting bugs or manipulating match results may lead to account restrictions or bans. This notice is a reminder to play fairly, not a finding of cheating.']);
 // V 2.0 rating reset: the receipt and reset commit together, once per database.
 await query('CREATE TABLE IF NOT EXISTS game_migrations (id TEXT PRIMARY KEY,applied BIGINT NOT NULL)');
 await transaction(async q=>{const receipt=await q('INSERT INTO game_migrations (id,applied) VALUES (?,?) ON CONFLICT(id) DO NOTHING',['rating-reset-v2',Date.now()]);if(receipt.changes)await q('UPDATE users SET rating=1000')});
 // The official-launch reset and its notice commit together exactly once.
 await transaction(async q=>{const receipt=await q('INSERT INTO game_migrations (id,applied) VALUES (?,?) ON CONFLICT(id) DO NOTHING',['creature-reset-first-official',Date.now()]);if(!receipt.changes)return;await q('UPDATE users SET sach_dna=0,sang_dna=0,jersey_dna=0,sach_unlocked=0,sang_unlocked=0,jersey_unlocked=0,sach_defeated=0,sang_defeated=0,jersey_defeated=0,dev_mask=0,fighter=CASE WHEN fighter>=4 THEN NULL ELSE fighter END');await q("DELETE FROM creature_encounters WHERE kind='creature'");await q('INSERT INTO account_notices (id,name,body,acknowledged) SELECT ?,name,?,0 FROM users WHERE 1=1 ON CONFLICT(id,name) DO NOTHING',['00-first-official-deployment','FIRST OFFICIAL DEPLOYMENT — Progress erased. Creature unlocks, DNA and Creature Map completion have been reset for everyone. Starter creatures remain available. Accounts, coins, ratings and earned rating badges are unchanged. Begin your journey again!']);});
 await query('UPDATE users SET achievement_1200=1 WHERE rating>=1200 AND achievement_1200=0');
 return {kind,close,
  pendingAccountNotice:async name=>(await query('SELECT id,body FROM account_notices WHERE name=? AND acknowledged=0 ORDER BY id LIMIT 1',[name])).rows[0]||null,
  acknowledgeAccountNotice:async(name,id)=>(await query('UPDATE account_notices SET acknowledged=? WHERE name=? AND id=?',[Date.now(),name,id])).changes>0,
  topRatings:async()=> (await query('SELECT name,rating FROM users ORDER BY rating DESC,name ASC LIMIT 3')).rows,
  toggleDevFighter:async(name,fighter)=>{if(name!=='venku067'||!Number.isInteger(fighter)||fighter<0||fighter>6)throw Error('Developer access required');return transaction(async q=>{const row=(await q('SELECT dev_mask,fighter,sach_unlocked,sang_unlocked,jersey_unlocked FROM users WHERE name=?'+(kind==='postgres'?' FOR UPDATE':''),[name])).rows[0];const mask=row.dev_mask^(1<<fighter);await q('UPDATE users SET dev_mask=? WHERE name=?',[mask,name]);if(fighter>=4&&!(mask&(1<<fighter))&&!row[fighter===6?'jersey_unlocked':fighter===5?'sang_unlocked':'sach_unlocked']&&row.fighter===fighter)await q('UPDATE users SET fighter=0 WHERE name=?',[name]);return !!(mask&(1<<fighter))})},
  createEncounter:async(id,name,fighter,seed,options={})=>query('INSERT INTO creature_encounters (id,name,fighter,seed,started,rules,kind,opponent,difficulty) VALUES (?,?,?,?,?,?,?,?,?)',[id,name,fighter,seed,Date.now(),13,options.kind||'creature',options.opponent??4,options.difficulty||1]),
  encounter:async(id,name)=>(await query('SELECT * FROM creature_encounters WHERE id=? AND name=?',[id,name])).rows[0],
  claimEncounter:async(id,name)=>transaction(async q=>{const row=(await q('SELECT * FROM creature_encounters WHERE id=? AND name=?'+(kind==='postgres'?' FOR UPDATE':''),[id,name])).rows[0];if(!row)throw Error('Encounter unavailable');if(row.claimed)return false;let granted;if(row.kind==='cpu'){await q('UPDATE users SET coins=coins+? WHERE name=?',[[5,25,125][row.difficulty-1],name]);granted=true}else{const key=row.opponent===6?'jersey':row.opponent===5?'sang':'sach',coins=key==='jersey'?250:100;const r=await q(`UPDATE users SET coins=coins+${coins},${key}_dna=${key}_dna+100,${key}_defeated=1 WHERE name=? AND ${key}_defeated=0`,[name]);granted=!!r.changes}await q('UPDATE creature_encounters SET claimed=1 WHERE id=? AND name=?',[id,name]);return granted}),
  awardPodium:async(round,placements,prizes)=>transaction(async q=>{const paid=[];for(const [index,name] of placements.entries()){const amount=prizes[index]||0;if(!name||amount<=0)continue;const id=round+':'+name;const inserted=await q('INSERT INTO coin_rewards (id,name,coins,placement) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING',[id,name,amount,index+1]);if(inserted.changes)await q('UPDATE users SET coins=coins+? WHERE name=?',[amount,name]);paid.push({name,coins:amount,placement:index+1})}return paid}),
  unlockCreature:async(name,creature)=>{if(!['sach','sang','jersey'].includes(creature))throw Error('Coming soon');const dna=creature+'_dna',owned=creature+'_unlocked',cost=creature==='jersey'?500:250;return transaction(async q=>{const row=(await q('SELECT '+owned+' AS owned FROM users WHERE name=?'+(kind==='postgres'?' FOR UPDATE':''),[name])).rows[0];if(row?.owned)return {unlocked:true,alreadyOwned:true};const r=await q(`UPDATE users SET coins=coins-${cost},${dna}=${dna}-100,${owned}=1 WHERE name=? AND coins>=${cost} AND ${dna}>=100 AND ${owned}=0${creature==='jersey'?' AND achievement_1200=1':''}`,[name]);return {unlocked:!!r.changes,alreadyOwned:false}})},
  recordDuelReview:async(id,code,winner,review)=>transaction(async q=>{
   const key='duel-inactivity:'+id;
   const evidence=review.players.map(p=>`${p.name}: longest inactivity ${p.longestIdle}s, movement ${p.distance} units, valid bite starts ${p.bites}`).join('\n');
   const body=`1v1 INACTIVITY REVIEW\nRoom: ${code} · Match: ${id}\nFinished: ${new Date().toISOString()}\nWinner: ${winner||'draw'} · Duration: ${review.duration}s\nFlagged: ${review.flagged.join(', ')}\n${evidence}\nTrigger: at least 20 continuous seconds without movement or a valid bite start. Input heartbeats and opponent pushing do not count as activity. Review flag only; this is not proof of alt farming and no automatic Elo wipe was applied.`;
   const inserted=await q('INSERT INTO update_ideas (id,sender,body,submitted) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING',[key,'System · Fair play',body,Date.now()]);
   if(!inserted.changes)return false;
   for(const name of review.flagged){const player=review.players.find(p=>p.name===name);await q('INSERT INTO account_notices (id,name,body,acknowledged) VALUES (?,?,?,0) ON CONFLICT(id,name) DO NOTHING',[key,name,`Your completed 1v1 in room ${code} included ${player.longestIdle} seconds without movement or a valid bite attempt. A report was sent to the developer for review. Inactivity alone is not proof of cheating; no automatic Elo wipe was applied. Please play actively. Farming alternate accounts, if detected, will result in an Elo wipe.`])}
   return true;
  }),
  addUpdateIdea:async(id,sender,body)=>query('INSERT INTO update_ideas (id,sender,body,submitted) VALUES (?,?,?,?)',[id,sender,body,Date.now()]),
  updateIdeas:async(offset)=> (await query('SELECT id,sender,body,submitted FROM update_ideas ORDER BY submitted DESC,id DESC LIMIT 51 OFFSET ?',[offset])).rows,
  championships:async()=> (await query('SELECT id,title,starts,ends,created_by,config FROM championships WHERE starts<=? AND ends>? ORDER BY starts DESC',[Date.now(),Date.now()])).rows.map(c=>({...c,config:c.config?JSON.parse(c.config):null})),
  createChampionship:async(id,title,ends,creator,config=null)=>query('INSERT INTO championships (id,title,starts,ends,created_by,config) VALUES (?,?,?,?,?,?)',[id,title,Date.now(),ends,creator,config?JSON.stringify(config):null]),
  endChampionship:async id=>query('UPDATE championships SET ends=? WHERE id=?',[Date.now(),id]),
  prepare(sql){return {get:async(...args)=>(await query(sql,args)).rows[0],run:async(...args)=>query(sql,args)}},
  stats:async name=>(await query('SELECT name,wins,losses,draws,rating,fighter,coins,sach_dna,sang_dna,sach_unlocked,sang_unlocked,dev_mask,sach_defeated,sang_defeated,jersey_dna,jersey_unlocked,jersey_defeated,achievement_1200 FROM users WHERE name=?',[name])).rows[0],
  createSession:async(name,expectedHash,token,expires)=>transaction(async q=>{const row=(await q('SELECT hash FROM users WHERE name=?'+(kind==='postgres'?' FOR SHARE':''),[name])).rows[0];if(!row||row.hash!==expectedHash)return false;await q('INSERT INTO sessions (token,name,expires) VALUES (?,?,?)',[token,name,expires]);return true}),
  changePassword:async(name,oldHash,salt,newHash,currentSession)=>transaction(async q=>{const updated=await q('UPDATE users SET salt=?,hash=? WHERE name=? AND hash=?',[salt,newHash,name,oldHash]);if(!updated.changes)return false;await q('DELETE FROM sessions WHERE name=? AND token<>?',[name,currentSession]);return true}),
  chooseFighter:async(name,fighter)=>{await query('UPDATE users SET fighter=? WHERE name=?',[fighter,name]);return (await query('SELECT fighter FROM users WHERE name=?',[name])).rows[0]?.fighter},
  recordResult:async(id,names,winner)=>transaction(async q=>{
   // Lock both profiles in a stable order; deduplicate results inside the transaction.
   for(let name of [...names].sort())await q('SELECT name FROM users WHERE name=?'+(kind==='postgres'?' FOR UPDATE':''),[name]);
   let inserted=await q('INSERT INTO results (id,player1,player2,winner,finished) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING',[id,names[0],names[1],winner,Date.now()]);if(!inserted.changes)return false;
   let profiles=await Promise.all(names.map(async n=>(await q('SELECT rating FROM users WHERE name=?',[n])).rows[0]));
   if(profiles.some(p=>!p))throw Error('Match profile missing');
   // Calculate one whole-point transfer from both pre-match ratings.
   const ratings=profiles.map(p=>Math.max(RATING_RULE.minRating,p.rating));let delta=0;
   if(winner!==null){const wi=names.indexOf(winner);if(wi<0)throw Error('Invalid match winner');const li=1-wi,transfer=Math.min(RATING_RULE.cap,Math.round(RATING_RULE.multiplier*ratings[li]/ratings[wi]),ratings[li]-RATING_RULE.minRating);delta=wi===0?transfer:-transfer;}

   for(let i=0;i<2;i++){let won=winner===names[i]?1:0,lost=winner!==null&&!won?1:0;await q('UPDATE users SET wins=wins+?,losses=losses+?,draws=draws+?,rating=? WHERE name=?',[won,lost,winner===null?1:0,ratings[i]+(i===0?delta:-delta),names[i]]);if(Math.max(ratings[i],ratings[i]+(i===0?delta:-delta))>=1200)await q('UPDATE users SET achievement_1200=1 WHERE name=?',[names[i]])}return true;
  })};
}





