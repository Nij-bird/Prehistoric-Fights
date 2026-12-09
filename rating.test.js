import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {openStore} from './storage.js';
test('ratio rating transfers use pre-match ratings, cap at 50 and remain zero-sum',async()=>{
 const dir=mkdtempSync(tmpdir()+'/pf-rating-test-');process.env.DATA_DIR=dir;let db=await openStore();
 try{for(let n of ['alpha','bravo'])await db.prepare('INSERT INTO users (name,salt,hash) VALUES (?,?,?)').run(n,'salt','test-hash');
 const cases=[
  {a:1000,b:1000,winner:'alpha',out:[1020,980]},
  {a:1000,b:2000,winner:'alpha',out:[1040,1960]},
  {a:2000,b:1000,winner:'alpha',out:[2010,990]},
  {a:2000,b:1000,winner:'bravo',out:[1960,1040]},
  {a:100,b:10000,winner:'alpha',out:[150,9950]},
  {a:10000,b:100,winner:'bravo',out:[9950,150]},
  {a:1000,b:1250,winner:'alpha',out:[1025,1225]},
  {a:1000,b:2000,winner:null,out:[1000,2000]},
  {a:1,b:5,winner:'alpha',out:[5,1]}
 ];
 for(let i=0;i<cases.length;i++){const c=cases[i];await db.prepare('UPDATE users SET rating=? WHERE name=?').run(c.a,'alpha');await db.prepare('UPDATE users SET rating=? WHERE name=?').run(c.b,'bravo');await db.recordResult('case-'+i,['alpha','bravo'],c.winner);let a=(await db.stats('alpha')).rating,b=(await db.stats('bravo')).rating;assert.deepEqual([a,b],c.out);assert.equal(a+b,c.a+c.b);assert.ok(Math.abs(a-c.a)<=50);assert.ok(Math.abs(b-c.b)<=50);assert.ok(a>=1&&b>=1);await db.recordResult('case-'+i,['alpha','bravo'],c.winner);assert.equal((await db.stats('alpha')).rating,a);assert.equal((await db.stats('bravo')).rating,b)}
 }finally{await db.close();rmSync(dir,{recursive:true,force:true})}
});
