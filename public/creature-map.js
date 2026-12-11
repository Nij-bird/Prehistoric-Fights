'use strict';
let mapOpponent=4,creatureMapBattle=false,encounterRun=null,collectionPage=0,rewardCloseCallback=null;const podiumViewed=new Set();
const creatureKey=i=>i===6?'jersey':i===5?'sang':'sach';
const mapDescriptions={
 'Bach Bex':'Wibki Marshlands · Fight Bach Bex in the marshlands.',
 'Frang Frex':'Tessie Lake · Fight Frang Frex directly. No Bach Bex victory required. Watch out for Slime Epidemic!',
 'Reddy Rex':'Meckgraw Plains · ✓ Starter creature available. Map encounter coming soon.',
 'Rahul Rex':'Meckgraw Plains · ✓ Starter creature available. Map encounter coming soon.',
 'Yaan Yex':'Grapstine Glaciers · ✓ Starter creature available. Map encounter coming soon.',
 'Milan Mex':'Grapstine Glaciers · ✓ Starter creature available. Map encounter coming soon.',
};
function selectMapCreature(name,boss=false){
 const jersey=name==='Jersey Devil',available=jersey?(isDev||!!playerProfile?.sach_defeated&&!!playerProfile?.sang_defeated):!boss&&['Bach Bex','Frang Frex'].includes(name);
 if(available)mapOpponent=jersey?6:name==='Frang Frex'?5:4;
 $('mapSelectionName').textContent=name;
 $('mapSelectionDescription').textContent=jersey?(available?'Regional Boss · Fight Jersey Devil for 100% DNA. Unlock with that DNA, 500 coins and the permanent 1200 Elo achievement.':'Defeat Bach Bex and Frang Frex to open this boss fight. '+(playerProfile?.sach_defeated?'✓ Bach Bex':'○ Bach Bex')+' · '+(playerProfile?.sang_defeated?'✓ Frang Frex':'○ Frang Frex')):boss?'Coming soon. Boss encounters are not available yet.':mapDescriptions[name]||'Coming soon.';
 const index=jersey?6:name==='Frang Frex'?5:name==='Bach Bex'?4:null,completed=index!==null&&!!playerProfile?.[creatureKey(index)+'_defeated'];
 if(completed)$('mapSelectionDescription').textContent+=' Completed · Fight again for no rewards.';
 $('fightMapCreature').textContent=completed?'Fight again · No rewards':'Fight '+name;$('fightMapCreature').disabled=!available;
 for(const el of document.querySelectorAll('[data-map-creature],[data-map-boss]'))el.setAttribute('aria-pressed',String((el.dataset.mapCreature||el.dataset.mapBoss)===name));
}
function openCreatureFight(){
 if(!account){showLogin();return}
 if(networkMode&&playing){notice('Finish your online match first.');return}
 const target=D[mapOpponent];$('creatureFightTitle').textContent='Are you ready to fight '+target.name+'?';$('mapFightDescription').textContent=mapOpponent===6?'Regional Boss: avoid the marked 6-unit dive zone. Devil flies for up to 5 seconds, then dives over 0.5 seconds. First clear grants 100% Jersey Devil DNA and 250 coins.':mapOpponent===5?'Fight Frang Frex at Tessie Lake. His tongue reaches 8 units; leave the slime puddle to escape its slowdown. No Bach Bex clear required.':'Fight Bach Bex in Wibki Marshlands. Dodge the narrow Wibki Wail beam while he channels at 35% speed.';$('beginCreatureFight').textContent='Yes, fight '+target.name;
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
  const encounter=await api('creature/start',{creature:creatureKey(mapOpponent)});
  const previousLevel=cpuLevel;cpuLevel=encounter.difficulty;
  try{networkMode=false;start(fighter,encounter.opponent)}finally{cpuLevel=previousLevel}
  if(!playing)throw Error('Choose your fighter before starting.');
  creatureMapBattle=true;encounterRun={id:encounter.id,kind:'creature',opponent:encounter.opponent,creature:creatureKey(encounter.opponent),rewardEligible:encounter.rewardEligible!==false,trace:[],finished:false,won:false};actors[1].encounterRandom=mapSeededRandom(encounter.seed);actors[1].aiLevel=encounter.difficulty;actors[1].mapEncounter=true;
  $('creatureFightDialog').close();say(D[encounter.opponent].name.toUpperCase()+' · '+(encounter.opponent===5?'TESSIE LAKE':'WIBKI MARSHLANDS'));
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
$('again').onclick=async()=>{if(creatureMapBattle&&!networkMode&&!spectating){if(encounterRun?.finished&&(!encounterRun.rewardEligible||playerProfile?.[(encounterRun?.creature||'sach')+'_defeated'])){openCreatureFight();return}if(encounterRun&&(encounterRun.won||actors[0]?.hp>0&&actors[1]?.hp<=0)){encounterRun.finished=true;encounterRun.won=true;return openCreatureRewards()}localMenu();showView('home');return}return ordinaryRematch()};
const ordinaryStart=start;
start=function(...args){creatureMapBattle=false;encounterRun=null;return ordinaryStart(...args)};

function mapSeededRandom(seed){let value=seed>>>0;return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296}}
function recordEncounter(event){if(encounterRun&&!encounterRun.finished&&actors.every(a=>a.hp>0)){if(encounterRun.trace.length<120000)encounterRun.trace.push(event);else encounterRun.tooLong=true}}
const mapAttack=attack,mapAbility=ability,mapCancel=cancelBite,mapStep=step;
attack=function(a,b,held=null){if(a===actors[0]&&playing&&!paused&&held!==null)recordEncounter([1,held?1:0]);return mapAttack(a,b,held)};
ability=function(a,...args){if(a===actors[0]&&playing&&!paused)recordEncounter([2]);return mapAbility(a,...args)};
cancelBite=function(a){if(a===actors[0]&&a.bite&&playing)recordEncounter([3]);return mapCancel(a)};
step=function(dt){
 const recording=!!encounterRun&&playing&&!paused&&!networkMode&&!spectating;
 if(recording&&actors.every(a=>a.hp>0)){const v=movementVector(),entry=[0,dt,v.x,v.z];if(dashQueued)entry.push(dashQueued.x,dashQueued.z);recordEncounter(entry)}
 mapStep(dt);
 if(recording&&!playing){const run=encounterRun;run.finished=true;run.won=actors[0].hp>0&&actors[1].hp<=0;if(run.kind==='cpu'){if(run.won)settleCpuRewards(run);else{$('viewBattleRewards').hidden=true;$('summary').textContent+=' · No coins for defeat.'}return}const eligible=run.rewardEligible&&!playerProfile?.[(encounterRun?.creature||'sach')+'_defeated'];$('choose').hidden=run.won&&eligible;$('exit').style.display='none';$('again').disabled=false;$('again').hidden=false;$('again').textContent=run.won&&eligible?'Move on to rewards':'Rematch';if(run.won)$('summary').textContent=eligible?D[run.opponent??4].name+' defeated! Your first-clear rewards are waiting.':D[run.opponent??4].name+' defeated again. First-clear rewards already collected.'}

};
async function openCreatureRewards(){
 if(!encounterRun?.won)return;
 $('rewardDnaName').textContent=D[encounterRun.opponent??4].name+' DNA';
 rewardCloseCallback=null;$('creatureRewardsDialog').classList.remove('dna-only');$('creatureRewardsDialog').querySelector('.coin-reward').hidden=false;$('creatureRewardsDialog').classList.remove('coins-only');$('creatureRewardsDialog').querySelector('.dna-reward').hidden=false;$('rewardsHeading').textContent='Your rewards';$('closeCreatureRewards').textContent='Back to Home';
 const dialog=$('creatureRewardsDialog');if(!dialog.open)dialog.showModal();
 $('closeCreatureRewards').disabled=false;$('retryCreatureRewards').hidden=true;$('rewardDna').textContent='0%';$('rewardCoins').textContent='0';dialog.classList.remove('revealing');$('rewardsNotice').textContent='Collecting your rewards…';
 try{
  if(encounterRun.tooLong)throw Error('This test encounter was too long to validate. Please try a shorter fight.');
  const r=await api('creature/claim',{id:encounterRun.id,trace:encounterRun.trace});const awardedCoins=r.rewards?.coins??(encounterRun.opponent===6?250:100);dialog.querySelector('.coin-reward').hidden=awardedCoins===0;showProfile(r.stats);encounterRun.claimed=true;
  $('rewardsNotice').textContent=r.granted?'Victory! Added to your account.':'These rewards were already added to your account.';
  dialog.classList.add('revealing');const began=performance.now();
  const animate=now=>{if(!dialog.open)return;const t=Math.min(1,(now-began)/850),coins=Math.max(0,Math.min(1,(now-began-300)/850));$('rewardDna').textContent=Math.round(t*100)+'%';$('rewardCoins').textContent=String(Math.round(coins*awardedCoins));if(coins<1)requestAnimationFrame(animate);else $('closeCreatureRewards').disabled=false};requestAnimationFrame(animate);
 }catch(error){$('rewardsNotice').textContent=error.message;$('retryCreatureRewards').hidden=false;$('closeCreatureRewards').disabled=false}
}
$('retryCreatureRewards').onclick=openCreatureRewards;
$('closeCreatureRewards').textContent='Back to Home';
$('closeCreatureRewards').onclick=()=>{$('creatureRewardsDialog').close();if(rewardCloseCallback){const callback=rewardCloseCallback;rewardCloseCallback=null;callback();return}localMenu();showView('home');pickerOpen=false;renderChosenFighter()};
$('creatureRewardsDialog').addEventListener('cancel',event=>{event.preventDefault();if(!$('closeCreatureRewards').disabled)$('closeCreatureRewards').click()});
const creatureStarterCards=[...$('cards').children].slice(0,4);
const biomeColors={plains:'Meckgraw Plains',glacier:'Grapstine Glaciers',marsh:'Wibki Marshlands',desert:'Dubtful Desert',volcano:'Venk Volcano'};
creatureStarterCards.forEach((card,i)=>{card.dataset.fighter=String(i);card.dataset.biome=i<2?'plains':'glacier';const tag=document.createElement('div');tag.className='collection-biome';tag.textContent=biomeColors[card.dataset.biome];card.prepend(tag)});
function requirementRow(label,value,required,suffix=''){
 const row=document.createElement('div');row.className='unlock-requirement';const title=document.createElement('span'),amount=document.createElement('strong'),bar=document.createElement('progress');title.textContent=label;amount.textContent=(value>=required?'✓ ':'')+value+suffix+' / '+required+suffix;bar.max=required;bar.value=Math.min(value,required);bar.setAttribute('aria-label',label+' progress');row.classList.toggle('met',value>=required);row.append(title,amount,bar);return row;
}
function canUseCreature(i){return !!D[i]&&(i<4||!!playerProfile?.[creatureKey(i)+'_unlocked']||isDev&&!!(playerProfile?.dev_mask&(1<<i)))}
function devToggleButton(i){const button=document.createElement('button');button.type='button';button.className='dev-unlock-toggle';button.dataset.devFighter=String(i);const enabled=!!(playerProfile?.dev_mask&(1<<i));button.textContent=enabled?'Dev Lock':'Dev Unlock';button.setAttribute('aria-pressed',String(enabled));button.onclick=async()=>{button.disabled=true;try{const r=await api('creature/dev-toggle',{fighter:i});showProfile(r.stats)}catch(error){$('collectionNotice').textContent=error.message;button.disabled=false}};return button}
function futureCreatureCard(name,biome,key=null,boss=false){
 const card=document.createElement('article');card.className='card future-creature'+(boss?' boss-creature':'');card.dataset.biome=biome;
 const owned=!!(key&&playerProfile?.[key+'_unlocked']),index=key==='jersey'?6:key==='sang'?5:4,implemented=['sach','sang','jersey'].includes(key),devAccess=implemented&&isDev&&!!(playerProfile?.dev_mask&(1<<index));if(implemented)card.dataset.fighter=String(index);card.classList.toggle('is-locked',!owned&&!devAccess);card.classList.toggle('is-unlocked',owned||devAccess);
 const tag=document.createElement('div');tag.className='collection-biome';tag.textContent=biomeColors[biome];const body=document.createElement('div');body.className='content';const badge=document.createElement('span');badge.className='collection-lock';badge.textContent=devAccess?'DEV UNLOCKED':owned?'✓ UNLOCKED':implemented?(boss?'REGIONAL BOSS · LOCKED':'LOCKED'):boss?'BOSS · COMING SOON':'COMING SOON';const title=document.createElement('h3');title.textContent=name;body.append(badge,title);if(!implemented){const coming=document.createElement('p');coming.className='coming-soon-note';coming.textContent='Coming soon · Not playable yet';body.append(coming)}
 if(implemented){const preview=document.createElement('canvas');preview.id=key+'CardPreview';preview.className='creature-card-preview';preview.dataset.previewFighter=String(index);preview.setAttribute('aria-label',name+' 3D preview');card.append(preview);const stats=document.createElement('p');stats.className='creature-brief';stats.textContent=key==='jersey'?'450 HP · 110 Max Attack · 75 Ground / 115 Air Speed · 4.5 range · 1.4s bite reload':key==='sang'?'650 HP · 35 Max Attack · 25 Speed · 8-unit tongue range':'900 HP · 50 Max Attack · 50 Speed · 6-unit bite range';const special=document.createElement('p');special.textContent=key==='jersey'?"Devil's Descent · 5s flight · L again to dive in 0.5s · 200 damage / 6-unit radius · 25s cooldown after landing":key==='sang'?'Slime Epidemic · stationary 10-unit radius · 8s duration · +30 own speed / −50% enemy speed inside · 25s cooldown':'Wibki Wail · 120 damage/s · 10 × 2.5 units · 1s wind-up + 3s channel · 30s cooldown';body.append(stats,special)}
 if(key&&!owned||implemented&&isDev){const dna=playerProfile?.[key+'_dna']||0,coins=playerProfile?.coins||0,cost=key==='jersey'?500:250,achievement=key!=='jersey'||!!playerProfile?.achievement_1200;body.append(requirementRow(name+' DNA',dna,100,'%'),requirementRow('Coins',coins,cost));if(key==='jersey')body.append(requirementRow('1200 Elo achievement (permanent)',achievement?1:0,1));if(!owned){const unlock=document.createElement('button');unlock.className='primary';unlock.textContent=dna>=100&&coins>=cost&&achievement?'Unlock '+name:'Requirements not met';unlock.disabled=dna<100||coins<cost||!achievement;unlock.dataset.unlock=key;unlock.onclick=async()=>{unlock.disabled=true;try{const r=await api('creature/unlock',{creature:key});showProfile(r.stats)}catch(error){$('collectionNotice').textContent=error.message;renderCreatureCollection()}};body.append(unlock)}}else if(!implemented){const note=document.createElement('p');note.textContent=owned?'Combat coming soon. Your creature is unlocked.':'Coming soon';body.append(note)}
 if(implemented&&isDev)body.append(devToggleButton(index));
 if(implemented&&(owned||devAccess)){const choose=document.createElement('button');choose.type='button';choose.className='primary';choose.textContent='Choose '+name;choose.dataset.pick=String(index);choose.onclick=()=>selectFighter(index);body.append(choose)}
 card.append(tag,body);return card;
}
function regionComingSoon(biome){const card=document.createElement('article');card.className='card future-creature coming-region';card.dataset.biome=biome;const body=document.createElement('div');body.className='content';const title=document.createElement('h3');title.textContent=biomeColors[biome];const note=document.createElement('p');note.textContent='Coming soon';body.append(title,note);card.append(body);return card}
function renderCreatureCollection(){
 if(!creatureStarterCards.length)return;
 for(const [i,card] of creatureStarterCards.entries()){card.querySelector('.dev-unlock-toggle')?.remove();if(isDev)card.append(devToggleButton(i))}
 const visible=pickerOpen||chosenFighter===null;$('collectionPager').hidden=!visible;
 if(collectionPage===0)$('cards').replaceChildren(...creatureStarterCards);
 else if(collectionPage===1)$('cards').replaceChildren(futureCreatureCard('Bach Bex','marsh','sach'),futureCreatureCard('Frang Frex','marsh','sang'),regionComingSoon('desert'));
 else if(collectionPage===2)$('cards').replaceChildren(regionComingSoon('volcano'));
 else $('cards').replaceChildren(futureCreatureCard('CM','plains',null,true),futureCreatureCard('Grapstine','glacier',null,true),futureCreatureCard('Jersey Devil','marsh','jersey',true),regionComingSoon('desert'),regionComingSoon('volcano'));
 $('fighterPickerHeading').querySelector('h2').textContent=['Your starter creatures','Discover new creatures','Venk Volcano','Biome bosses'][collectionPage];
 $('fighterPickerHeading').querySelector('span').textContent='Page '+(collectionPage+1)+' / 4';
 for(const b of document.querySelectorAll('[data-collection-page]')){const active=Number(b.dataset.collectionPage)===collectionPage;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
}
function setCollectionPage(page){collectionPage=page;$('collectionNotice').textContent='';renderCreatureCollection()}
const collectionNotice=document.createElement('p');collectionNotice.id='collectionNotice';collectionNotice.setAttribute('role','status');$('cards').after(collectionNotice);
for(const button of document.querySelectorAll('[data-collection-page]'))button.onclick=()=>setCollectionPage(Number(button.dataset.collectionPage));
const collectionProfile=showProfile,collectionChosen=renderChosenFighter;
function markMapCompletion(node,name,completed,available){if(!node)return;node.classList.toggle('completed',completed);node.classList.toggle('available',available);node.firstChild.textContent=(completed?'✓ ':'')+name+' ';let label=node.querySelector('small');if(!label){label=document.createElement('small');node.append(label)}label.replaceChildren();const text=document.createElement('span');text.className='map-default-label';text.textContent=completed?'COMPLETED':available?'FIGHT AVAILABLE':'BEAT BACH + FRANG';label.append(text);if(completed){const again=document.createElement('span');again.className='map-replay-label';again.textContent='Fight again · No rewards';label.append(again);node.title='Completed · Fight again for no rewards';node.setAttribute('aria-label',name+' — Completed. Fight again for no rewards.')}else{node.removeAttribute('title');node.setAttribute('aria-label',name+(available?' — Fight available':' — Defeat Bach Bex and Frang Frex first'))}}
showProfile=function(s){collectionProfile(s);renderCreatureCollection();markMapCompletion(document.querySelector('[data-map-boss="Jersey Devil"]'),'Jersey Devil',!!s?.jersey_defeated,!!(isDev||s?.sach_defeated&&s?.sang_defeated));for(const [name,key] of [['Bach Bex','sach'],['Frang Frex','sang']])markMapCompletion(document.querySelector('[data-map-creature="'+name+'"]'),name,!!s?.[key+'_defeated'],true)};
renderChosenFighter=function(){collectionChosen();renderCreatureCollection()};
renderCreatureCollection();

async function beginRewardCpuBattle(){
 if(!cpuOpponentAvailable(cpuSlot))throw Error('Unlock that creature before choosing it as a CPU opponent.');
 const response=await api('cpu/start',{opponent:cpuSlot,difficulty:cpuLevel});
 $('roomWindow').close();networkMode=false;start(chosenFighter,response.opponent);
 actors[1].aiLevel=response.difficulty;actors[1].encounterRandom=mapSeededRandom(response.seed);
 encounterRun={id:response.id,kind:'cpu',trace:[],finished:false,won:false,difficulty:response.difficulty};
}
async function settleCpuRewards(run){
 const button=$('viewBattleRewards');button.hidden=false;button.disabled=true;button.textContent='Saving rewards…';
 const claim=async()=>{try{if(run.tooLong)throw Error('Battle too long to validate rewards.');const result=await api('cpu/claim',{id:run.id,trace:run.trace});showProfile(result.stats);run.reward=result.rewards.coins;run.claimed=true;if(encounterRun===run){button.disabled=false;button.textContent='View rewards · '+run.reward+' coins';button.onclick=()=>showCoinReward(run.reward,'CPU battle rewards',()=>{})}}catch(error){if(encounterRun===run){button.disabled=false;button.textContent='Retry rewards';button.onclick=claim;$('summary').textContent+=' · '+error.message}}};await claim();
}
function showCoinReward(coins,title,after){
 const dialog=$('creatureRewardsDialog');rewardCloseCallback=after;dialog.classList.remove('dna-only');dialog.querySelector('.coin-reward').hidden=false;dialog.classList.add('coins-only');dialog.classList.remove('revealing');dialog.querySelector('.dna-reward').hidden=true;$('rewardsHeading').textContent=title;$('rewardsNotice').textContent='Added '+coins+' coins to your account.';$('retryCreatureRewards').hidden=true;$('closeCreatureRewards').textContent='Back to results';$('closeCreatureRewards').disabled=false;$('rewardCoins').textContent='0';if(!dialog.open)dialog.showModal();dialog.classList.add('revealing');const began=performance.now(),animate=now=>{if(!dialog.open)return;const t=Math.min(1,(now-began)/1000);$('rewardCoins').textContent=String(Math.round(coins*t));if(t<1)requestAnimationFrame(animate)};requestAnimationFrame(animate);
}
function syncPodiumResult(state){
 if(spectating||state.mode!=='ffa'||state.phase!=='finished')return;
 const prize=(state.rewards||[]).find(p=>p.name===account),button=$('viewBattleRewards');
 if(state.rewardStatus==='failed'){$('end').classList.remove('podium-reward-pending');button.hidden=true;return}
 if(!prize||podiumViewed.has(state.id)){$('end').classList.remove('podium-reward-pending');return}
 $('end').classList.add('podium-reward-pending');button.hidden=false;button.disabled=state.rewardStatus!=='saved';button.textContent=state.rewardStatus==='saved'?'View rewards · '+prize.coins+' coins':'Saving rewards…';
 button.onclick=()=>showCoinReward(prize.coins,'Championship · Place '+prize.placement,()=>{podiumViewed.add(state.id);$('end').classList.remove('podium-reward-pending');$('choose').hidden=false;button.hidden=true});
}
