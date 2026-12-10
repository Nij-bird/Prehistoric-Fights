'use strict';
let creatureMapBattle=false;
const mapDescriptions={
 'Sach Bex':'Wibki Marshlands · Test encounter available. Fight a level 1 Buns CPU using Saan Yex’s model and stats.',
 'Sang Frex':'Tessie Lake · Unlock later. This encounter is not available yet.',
 'Seddy Rex':'Meckgraw Plains · ✓ Starter creature available.',
 'Sahul Rex':'Meckgraw Plains · ✓ Starter creature available.',
 'Saan Yex':'Grapstine Glaciers · ✓ Starter creature available.',
 'Silan Mex':'Grapstine Glaciers · ✓ Starter creature available.',
 'Sen Bex':'Dubtful Desert · Region locked. Unlock later.',
 'Sabh Lex':'Dubtful Desert · Region locked. Unlock later.',
 'Sonch Gex':'Venk Volcano · Region locked. Unlock later.'
};
function selectMapCreature(name,boss=false){
 $('mapSelectionName').textContent=name;
 $('mapSelectionDescription').textContent=boss?'Fight the animals to unlock the boss. Boss encounters are locked for now.':mapDescriptions[name]||'Unlock later.';
 $('fightMapCreature').disabled=boss||name!=='Sach Bex';
 for(const el of document.querySelectorAll('[data-map-creature="Sach Bex"]'))el.setAttribute('aria-pressed',String(!boss&&name==='Sach Bex'));
}
function openCreatureFight(){
 if(!account){showLogin();return}
 if(networkMode&&playing){notice('Finish your online match first.');return}
 const select=$('mapFighterChoice');select.replaceChildren();
 D.forEach((d,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=d.name;select.append(option)});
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
  const previousLevel=cpuLevel;cpuLevel=1;
  try{networkMode=false;start(fighter,3)}finally{cpuLevel=previousLevel}
  if(!playing)throw Error('Choose your fighter before starting.');
  creatureMapBattle=true;actors[1].d={...D[3],name:'Sach Bex (test)'};actors[1].aiLevel=1;
  $('creatureFightDialog').close();say('SACH BEX · TEST ENCOUNTER · Buns CPU');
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
$('again').onclick=async()=>{if(creatureMapBattle&&!networkMode&&!spectating){creatureMapBattle=false;localMenu();showView('creatureMap');openCreatureFight();return}return ordinaryRematch()};
const ordinaryStart=start;
start=function(...args){creatureMapBattle=false;return ordinaryStart(...args)};
