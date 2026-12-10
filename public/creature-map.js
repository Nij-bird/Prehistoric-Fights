'use strict';
let creatureMapBattle=false,encounterRun=null,collectionPage=0;
const mapDescriptions={
 'Sach Bex':'Wibki Marshlands · Test encounter available. Fight a level 1 Buns CPU against Sach Bex.',
 'Sang Frex':'Tessie Lake · Unlock later. This encounter is not available yet.',
 'Seddy Rex':'Meckgraw Plains · ✓ Starter creature available.',
 'Sahul Rex':'Meckgraw Plains · ✓ Starter creature available.',
 'Saan Yex':'Grapstine Glaciers · ✓ Starter creature available.',
 'Silan Mex':'Grapstine Glaciers · ✓ Starter creature available.',
};
function selectMapCreature(name,boss=false){
 $('mapSelectionName').textContent=name;
 $('mapSelectionDescription').textContent=boss?'Coming soon. Boss encounters are not available yet.':mapDescriptions[name]||'Unlock later.';
 $('fightMapCreature').textContent='Fight '+name;
 $('fightMapCreature').disabled=boss||name!=='Sach Bex';
 for(const el of document.querySelectorAll('[data-map-creature="Sach Bex"]'))el.setAttribute('aria-pressed',String(!boss&&name==='Sach Bex'));
}
function openCreatureFight(){
 if(!account){showLogin();return}
 if(networkMode&&playing){notice('Finish your online match first.');return}
 const select=$('mapFighterChoice');select.replaceChildren();
 D.forEach((d,i)=>{if(!canUseCreature(i))return;const option=document.createElement('option');option.value=String(i);option.textContent=d.name;select.append(option)});
 select.value=String(chosenFighter??0);$('mapFightNotice').textContent='';renderMapFightStats();
 if(!$('creatureFightDialog').open)$('creatureFightDialog').showModal();
}
function renderMapFightStats(){const d=D[Number($('mapFighterChoice').value)];$('mapFightStats').textContent=d?`${d.hp} HP · ${d.atk} Max Attack · ${d.speed} Speed · ${d.ability}`:''}
async function beginCreatureFight(){
 if(networkMode&&playing){$('mapFightNotice').textContent='Finish your online match first.';return}
 const fighter=Number($('mapFighterChoice').value);if(!D[fighter])return;
 const button=$('beginCreatureFight');button.disabled=true;$('mapFighterChoice').disabled=true;
 try{
  if(chosenFighter!==fighter){const r=await api('fighter',{fighter});showProfile(r.stats);if(chosenFighter!==fighter)throw Error('Could not select that fighter. Try again.')}
  const encounter=await api('creature/start',{});
  const previousLevel=cpuLevel;cpuLevel=1;
  try{networkMode=false;start(fighter,4)}finally{cpuLevel=previousLevel}
  if(!playing)throw Error('Choose your fighter before starting.');
  creatureMapBattle=true;encounterRun={id:encounter.id,trace:[],finished:false,won:false};actors[1].encounterRandom=mapSeededRandom(encounter.seed);actors[1].aiLevel=1;
  $('creatureFightDialog').close();say('SACH BEX · WIBKI MARSHLANDS · Buns CPU');
 }catch(error){$('mapFightNotice').textContent=error.message}
 finally{button.disabled=false;$('mapFighterChoice').disabled=false}
}
$('creatureMapTab').onclick=()=>showView('creatureMap');
for(const el of document.querySelectorAll('[data-map-creature]'))el.onclick=()=>selectMapCreature(el.dataset.mapCreature);
for(const el of document.querySelectorAll('[data-map-boss]'))el.onclick=()=>selectMapCreature(el.dataset.mapBoss,true);
$('fightMapCreature').onclick=openCreatureFight;
$('mapFighterChoice').onchange=renderMapFightStats;
$('beginCreatureFight').onclick=beginCreatureFight;
$('cancelCreatureFight').onclick=()=>$('creatureFightDialog').close();
const ordinaryRematch=$('again').onclick;
$('again').onclick=async()=>{if(creatureMapBattle&&!networkMode&&!spectating){if(encounterRun&&(encounterRun.won||actors[0]?.hp>0&&actors[1]?.hp<=0)){encounterRun.finished=true;encounterRun.won=true;return openCreatureRewards()}localMenu();showView('home');return}return ordinaryRematch()};
const ordinaryStart=start;
start=function(...args){creatureMapBattle=false;encounterRun=null;return ordinaryStart(...args)};

function mapSeededRandom(seed){let value=seed>>>0;return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296}}
function recordEncounter(event){if(creatureMapBattle&&encounterRun&&!encounterRun.finished&&actors.every(a=>a.hp>0)){if(encounterRun.trace.length<120000)encounterRun.trace.push(event);else encounterRun.tooLong=true}}
const mapAttack=attack,mapAbility=ability,mapCancel=cancelBite,mapStep=step;
attack=function(a,b,held=null){if(a===actors[0]&&playing&&!paused&&held!==null)recordEncounter([1,held?1:0]);return mapAttack(a,b,held)};
ability=function(a,...args){if(a===actors[0]&&playing&&!paused)recordEncounter([2]);return mapAbility(a,...args)};
cancelBite=function(a){if(a===actors[0]&&a.bite&&playing)recordEncounter([3]);return mapCancel(a)};
step=function(dt){
 const recording=creatureMapBattle&&encounterRun&&playing&&!paused&&!networkMode&&!spectating;
 if(recording&&actors.every(a=>a.hp>0)){const v=movementVector(),entry=[0,dt,v.x,v.z];if(dashQueued)entry.push(dashQueued.x,dashQueued.z);recordEncounter(entry)}
 mapStep(dt);
 if(recording&&!playing){encounterRun.finished=true;encounterRun.won=actors[0].hp>0&&actors[1].hp<=0;$('choose').hidden=true;$('exit').style.display='none';if(!encounterRun.won)$('again').textContent='Back to Home';if(encounterRun.won){$('again').textContent='Move on to rewards';$('again').disabled=false;$('again').hidden=false;$('choose').hidden=true;$('exit').style.display='none';$('summary').textContent='Sach Bex defeated! Your DNA and coins are waiting.'}}
};
async function openCreatureRewards(){
 if(!encounterRun?.won)return;
 const dialog=$('creatureRewardsDialog');if(!dialog.open)dialog.showModal();
 $('closeCreatureRewards').disabled=false;$('retryCreatureRewards').hidden=true;$('rewardDna').textContent='0%';$('rewardCoins').textContent='0';dialog.classList.remove('revealing');$('rewardsNotice').textContent='Collecting your rewards…';
 try{
  if(encounterRun.tooLong)throw Error('This test encounter was too long to validate. Please try a shorter fight.');
  const r=await api('creature/claim',{id:encounterRun.id,trace:encounterRun.trace});showProfile(r.stats);encounterRun.claimed=true;
  $('rewardsNotice').textContent=r.granted?'Victory! Added to your account.':'These rewards were already added to your account.';
  dialog.classList.add('revealing');const began=performance.now();
  const animate=now=>{if(!dialog.open)return;const t=Math.min(1,(now-began)/850),coins=Math.max(0,Math.min(1,(now-began-300)/850));$('rewardDna').textContent=Math.round(t*100)+'%';$('rewardCoins').textContent=String(Math.round(coins*100));if(coins<1)requestAnimationFrame(animate);else $('closeCreatureRewards').disabled=false};requestAnimationFrame(animate);
 }catch(error){$('rewardsNotice').textContent=error.message;$('retryCreatureRewards').hidden=false;$('closeCreatureRewards').disabled=false}
}
$('retryCreatureRewards').onclick=openCreatureRewards;
$('closeCreatureRewards').textContent='Back to Home';
$('closeCreatureRewards').onclick=()=>{$('creatureRewardsDialog').close();localMenu();showView('home');pickerOpen=false;renderChosenFighter()};
$('creatureRewardsDialog').addEventListener('cancel',event=>{event.preventDefault();if(!$('closeCreatureRewards').disabled)$('closeCreatureRewards').click()});
const starterCards=[...$('cards').children].slice(0,4);
const biomeColors={plains:'Meckgraw Plains',glacier:'Grapstine Glaciers',marsh:'Wibki Marshlands',desert:'Dubtful Desert',volcano:'Venk Volcano'};
starterCards.forEach((card,i)=>{card.dataset.biome=i<2?'plains':'glacier';const tag=document.createElement('div');tag.className='collection-biome';tag.textContent=biomeColors[card.dataset.biome];card.prepend(tag)});
function requirementRow(label,value,required,suffix=''){
 const row=document.createElement('div');row.className='unlock-requirement';const title=document.createElement('span'),amount=document.createElement('strong'),bar=document.createElement('progress');title.textContent=label;amount.textContent=(value>=required?'✓ ':'')+value+suffix+' / '+required+suffix;bar.max=required;bar.value=Math.min(value,required);bar.setAttribute('aria-label',label+' progress');row.classList.toggle('met',value>=required);row.append(title,amount,bar);return row;
}
function canUseCreature(i){return i<4||i===4&&(!!playerProfile?.sach_unlocked||isDev&&!!(playerProfile?.dev_mask&16))}
function devToggleButton(i){const button=document.createElement('button');button.type='button';button.className='dev-unlock-toggle';button.dataset.devFighter=String(i);const enabled=!!(playerProfile?.dev_mask&(1<<i));button.textContent=enabled?'Dev Lock':'Dev Unlock';button.setAttribute('aria-pressed',String(enabled));button.onclick=async()=>{button.disabled=true;try{const r=await api('creature/dev-toggle',{fighter:i});showProfile(r.stats)}catch(error){$('collectionNotice').textContent=error.message;button.disabled=false}};return button}
function futureCreatureCard(name,biome,key=null,boss=false){
 const card=document.createElement('article');card.className='card future-creature'+(boss?' boss-creature':'');card.dataset.biome=biome;
 const owned=!!(key&&playerProfile?.[key+'_unlocked']),implemented=key==='sach',devAccess=implemented&&isDev&&!!(playerProfile?.dev_mask&16);card.classList.toggle('is-locked',!owned&&!devAccess);card.classList.toggle('is-unlocked',owned||devAccess);
 const tag=document.createElement('div');tag.className='collection-biome';tag.textContent=biomeColors[biome];const body=document.createElement('div');body.className='content';const badge=document.createElement('span');badge.className='collection-lock';badge.textContent=devAccess?'DEV UNLOCKED':owned?'✓ UNLOCKED':boss?'LOCKED BOSS':'LOCKED';const title=document.createElement('h3');title.textContent=name;body.append(badge,title);
 if(implemented){const preview=document.createElement('canvas');preview.id='sachCardPreview';preview.setAttribute('aria-label','Sach Bex 3D preview');card.append(preview);const stats=document.createElement('p');stats.textContent='900 HP · 50 Max Attack · 50 Speed · 5-unit bite range';const special=document.createElement('p');special.textContent='Wibki Wail · 300 damage/s · 9 × 2.5 units · 3s channel · 30s cooldown';body.append(stats,special)}
 if(key&&!owned||implemented&&isDev){const dna=playerProfile?.[key+'_dna']||0,coins=playerProfile?.coins||0;body.append(requirementRow(name+' DNA',dna,100,'%'),requirementRow('Coins',coins,250));if(!owned){const unlock=document.createElement('button');unlock.className='primary';unlock.textContent=dna>=100&&coins>=250?'Unlock '+name:'Requirements not met';unlock.disabled=dna<100||coins<250;unlock.dataset.unlock=key;unlock.onclick=async()=>{unlock.disabled=true;try{const r=await api('creature/unlock',{creature:key});showProfile(r.stats)}catch(error){$('collectionNotice').textContent=error.message;renderCreatureCollection()}};body.append(unlock)}}else if(!implemented){const note=document.createElement('p');note.textContent=owned?'Combat coming soon. Your creature is unlocked.':'Coming soon';body.append(note)}
 if(implemented&&isDev)body.append(devToggleButton(4));
 if(implemented&&(owned||devAccess)){const choose=document.createElement('button');choose.type='button';choose.className='primary';choose.textContent='Choose Sach Bex';choose.dataset.pick='4';choose.onclick=()=>selectFighter(4);body.append(choose)}
 card.append(tag,body);return card;
}
function regionComingSoon(biome){const card=document.createElement('article');card.className='card future-creature coming-region';card.dataset.biome=biome;const body=document.createElement('div');body.className='content';const title=document.createElement('h3');title.textContent=biomeColors[biome];const note=document.createElement('p');note.textContent='Coming soon';body.append(title,note);card.append(body);return card}
function renderCreatureCollection(){
 if(!starterCards.length)return;
 for(const [i,card] of starterCards.entries()){card.querySelector('.dev-unlock-toggle')?.remove();if(isDev)card.append(devToggleButton(i))}
 const visible=pickerOpen||chosenFighter===null;$('collectionPager').hidden=!visible;
 if(collectionPage===0)$('cards').replaceChildren(...starterCards);
 else if(collectionPage===1)$('cards').replaceChildren(futureCreatureCard('Sach Bex','marsh','sach'),futureCreatureCard('Sang Frex','marsh','sang'),regionComingSoon('desert'));
 else if(collectionPage===2)$('cards').replaceChildren(regionComingSoon('volcano'));
 else $('cards').replaceChildren(futureCreatureCard('CM','plains',null,true),futureCreatureCard('Grapstine','glacier',null,true),futureCreatureCard('Jersey Devil','marsh',null,true),regionComingSoon('desert'),regionComingSoon('volcano'));
 $('fighterPickerHeading').querySelector('h2').textContent=['Your starter creatures','Discover new creatures','Venk Volcano','Biome bosses'][collectionPage];
 $('fighterPickerHeading').querySelector('span').textContent='Page '+(collectionPage+1)+' / 4';
 for(const b of document.querySelectorAll('[data-collection-page]')){const active=Number(b.dataset.collectionPage)===collectionPage;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
}
function setCollectionPage(page){collectionPage=page;$('collectionNotice').textContent='';renderCreatureCollection()}
const collectionNotice=document.createElement('p');collectionNotice.id='collectionNotice';collectionNotice.setAttribute('role','status');$('cards').after(collectionNotice);
for(const button of document.querySelectorAll('[data-collection-page]'))button.onclick=()=>setCollectionPage(Number(button.dataset.collectionPage));
const collectionProfile=showProfile,collectionChosen=renderChosenFighter;
showProfile=function(s){collectionProfile(s);renderCreatureCollection();const sach=document.querySelector('[data-map-creature="Sach Bex"]');if(sach){sach.classList.toggle('completed',!!s?.sach_unlocked);sach.firstChild.textContent=s?.sach_unlocked?'✓ Sach Bex ':'Sach Bex '}};
renderChosenFighter=function(){collectionChosen();renderCreatureCollection()};
renderCreatureCollection();
