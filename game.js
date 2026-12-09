export const D=[{name:'Seddy Rex',role:'Rapid Attacker',hp:500,atk:70,speed:90,energy:40,cost:20,duration:3,ba:30,bs:20,ability:'Rapid Assault',color:'#9e5840',art:'https://chatgpt.com/api/library/files/libfile_d5337a244ee08191b6cff3bfe27afa9b/download'},{name:'Sahul Rex',role:'Heavy Attacker',hp:800,atk:90,speed:30,energy:50,cost:30,duration:7,ba:50,bs:0,ability:'Primordial Damage',color:'#454739',art:'https://chatgpt.com/api/library/files/libfile_3f7bab21d42481918136ab0799ea8a08/download'},{name:'Silan Mex',role:'Agile Attacker',hp:600,atk:80,speed:80,energy:30,cost:20,duration:10,ba:30,bs:20,reach:3.65,ability:'Special Ability',color:'#d5d8d1',art:'https://chatgpt.com/api/library/files/libfile_3f4fe1921aac8191b215ee329e1262d0/download'}];
export const COMBAT={range:3.65,dashDistance:3,dashDuration:.18,dashCooldown:2,dashCost:8,turnRate:5};
export function actor(i,x){return {d:D[i],i,x,z:0,a:x<0?Math.PI/2:-Math.PI/2,hp:D[i].hp,en:D[i].energy,buff:0,cd:0,swing:0,walk:0,moving:false,hurt:0,bite:null,dashCd:0,dashLeft:0}}
export function effectiveSpeed(a){return a.d.speed+(a.buff>0?a.d.bs:0)}
export function faceOpponent(a,b,dt){if(a.bite||a.dashLeft>0)return;const target=Math.atan2(b.x-a.x,b.z-a.z),delta=Math.atan2(Math.sin(target-a.a),Math.cos(target-a.a));a.a+=Math.max(-COMBAT.turnRate*dt,Math.min(COMBAT.turnRate*dt,delta))}
export function biteWindow(a,b){const dist=Math.hypot(b.x-a.x,b.z-a.z),edge=Math.max(0,Math.min(1,(dist-2.85)/(.8))),width=.24-.14*edge;return {dist,inRange:dist<=COMBAT.range,width,low:.5-width/2,high:.5+width/2}}
export function tickCombat(a,dt){for(const k of ['cd','buff','swing','hurt','dashCd'])a[k]=Math.max(0,(a[k]||0)-dt);if(a.bite){a.bite.elapsed+=dt;if(a.bite.elapsed>2*a.bite.perfect){a.bite=null;a.biteResult='Too late';a.swing=.25}}}
export function ability(a,user=false){if(a.buff>0){if(user)say('Ability already active');return}if(a.en<a.d.cost){if(user)say('Need '+a.d.cost+' energy');return}a.en-=a.d.cost;a.buff=a.d.duration;if(user)say(a.d.ability+'!');burst(a.x,2,a.z,'#f9d574',16)}
export function attack(a,b){if(a.hp<=0)return;if(!a.bite){if(a.cd>0||a.en<a.d.energy*.1)return;a.en-=a.d.energy*.1;const perfect=6/Math.sqrt(effectiveSpeed(a));a.bite={elapsed:0,perfect};a.cd=perfect;a.biteResult='';return}
 const charge=a.bite,progress=charge.elapsed/(2*charge.perfect),w=biteWindow(a,b);a.bite=null;a.swing=.38;const dx=b.x-a.x,dz=b.z-a.z,dot=(Math.sin(a.a)*dx+Math.cos(a.a)*dz)/Math.max(w.dist,.01);
 a.biteResult=!w.inRange?'Out of range':progress<w.low?'Too early':progress>w.high?'Too late':dot<=.25?'Missed aim':'Hit!';
 if(a.biteResult!=='Hit!')return;const damage=a.d.atk+(a.buff>0?a.d.ba:0);b.hp=Math.max(0,b.hp-damage);b.hurt=.2;burst(b.x,2.3,b.z,'#fff0b2',10);particles.push({x:b.x,y:4,z:b.z,t:1,life:1,text:'−'+damage});if(a===actors[0])shake=.14;b.x+=dx/Math.max(w.dist,.01)*.4;b.z+=dz/Math.max(w.dist,.01)*.4;clampArena(b);
}
export function dash(a){if(a.hp<=0||a.dashCd>0||a.dashLeft>0||a.en<COMBAT.dashCost)return false;a.en-=COMBAT.dashCost;a.dashCd=COMBAT.dashCooldown;a.dashLeft=COMBAT.dashDuration;a.dashAngle=a.a;return true}
export function clampArena(a){const r=Math.hypot(a.x,a.z);if(r>13){a.x*=13/r;a.z*=13/r}}
export function move(a,dx,dz,dt){const len=Math.hypot(dx,dz);a.dashing=a.dashLeft>0;a.moving=len>0||a.dashing;if(a.dashing){const used=Math.min(dt,a.dashLeft),distance=COMBAT.dashDistance*used/COMBAT.dashDuration;a.x+=Math.sin(a.dashAngle)*distance;a.z+=Math.cos(a.dashAngle)*distance;a.dashLeft=Math.max(0,a.dashLeft-used);a.walk+=distance*3}else if(len){const distance=effectiveSpeed(a)*.065*dt;a.x+=dx/len*distance;a.z+=dz/len*distance;a.walk+=distance*3}else a.en=Math.min(a.d.energy,a.en+5*dt);clampArena(a)}

function burst(){} function say(){} const particles={push(){}}; const actors=[]; let shake=0;


