export const cardStarterCards = [
  {id:'rahul', name:'Rahul Rex', biome:'Meckgraw Plains', rarity:'Common', stars:1},
  {id:'reddy', name:'Reddy Rex', biome:'Meckgraw Plains', rarity:'Common', stars:1},
  {id:'yaan', name:'Yaan Yex', biome:'Grapstine Glaciers', rarity:'Common', stars:1},
  {id:'milan', name:'Milan Mex', biome:'Grapstine Glaciers', rarity:'Common', stars:1}
];
export const cardBattleRoster = {
  rahul: {
    hp: 800, attack: 90, passive: 'Thick Skin', passiveText: 'Immune to damage over time.', blocksDot: true,
    moves: [
      {name:'Bite', multiplier:1, reload:0, text:'1× attack.'},
      {name:'Roar', stun:1, boost:1.5, boostTurns:3, reload:3, text:'Stuns for 1 turn and boosts your attack to 1.5× for the next 3 turns.'},
      {name:'Armor-Piercing Bite', multiplier:1.5, pierces:true, reload:2, text:'1.5× attack. Pierces shields.'}
    ]
  },
  reddy: {
    hp: 400, attack: 80, passive: 'Integral Intimidation', passiveText: 'Reduces the active opponent’s attack by 20.', intimidates:20,
    moves: [
      {name:'Bite', multiplier:1, reload:0, text:'1× attack.'},
      {name:'Rip', multiplier:1, dot:4, reload:3, text:'1× attack, followed by 4 damage ticks. The first tick deals 0.5× of the attack used by Rip, then the damage halves each turn.'},
      {name:'Shield', shield:0.75, reload:0, text:'Blocks 75% of incoming damage for 1 opposing turn. Armor-piercing moves bypass it.'}
    ]
  },
  milan: {
    hp: 600, attack: 60, passive: 'Recovery', passiveText: 'Immune to stuns. Still takes damage from the hit.', blocksStun:true,
    moves: [
      {name:'Strike', multiplier:1, reload:0, text:'1× attack.'},
      {name:'Rampage', healthFraction:0.25, reload:3, text:'Deals damage equal to 25% of the opponent’s current HP.'},
      {name:'Pounce', multiplier:1.5, stun:2, reload:3, text:'1.5× attack. Stuns for 2 turns.'}
    ]
  },
  yaan: {
    hp: 2000, attack: 30, passive: 'Unpenetrable Armor', passiveText: 'Reduces incoming damage by 30%, including armor-piercing hits.', armor:0.30,
    moves: [
      {name:'Strike', multiplier:1, reload:0, text:'1× attack.'},
      {name:'Stomp', multiplier:1.5, stun:2, reload:4, text:'1.5× attack. Stuns for 2 turns.'},
      {name:'Ultimate Squish', multiplier:5, stun:2, reload:10, text:'5× attack. Stuns for 2 turns.'}
    ]
  }
};

export function createCardBattle(playerDeck, cpuDeck) {
  const makeTeam = deck => ({
    active:0, turn:0,
    cards:deck.map(id => ({id, hp:cardBattleRoster[id].hp, ready:[0,0,0], stun:0, dots:[], shield:0, boostUntil:0, boost:1}))
  });
  const battle = {player:makeTeam(playerDeck), cpu:makeTeam(cpuDeck), side:'player', winner:null, log:[]};
  beginCardTurn(battle);
  return battle;
}

export const activeBattleCard = team => team.cards[team.active];
export const rosterCard = card => cardBattleRoster[card.id];
export const battleCardName = card => cardStarterCards.find(starter => starter.id === card.id).name;
const formatCardDamage = value => Number(value.toFixed(2)).toString();
const dealsCardDamage = (card, amount, pierces = false) => {
  const armor = rosterCard(card).armor || 0;
  const shield = pierces ? 0 : card.shield;
  const lost = Math.min(card.hp, amount * (1 - armor) * (1 - shield));
  card.hp -= lost;
  return lost;
};

function cardKnockout(battle, side) {
  const team = battle[side];
  const card = activeBattleCard(team);
  if (card.hp > 0) return false;
  battle.log.push(battleCardName(card) + ' was knocked out.');
  team.active = team.cards.findIndex(fighter => fighter.hp > 0);
  if (!activeBattleCard(team)) battle.winner = side === 'player' ? 'cpu' : 'player';
  else battle.log.push(battleCardName(activeBattleCard(team)) + ' enters the battle.');
  return true;
}

function beginCardTurn(battle) {
  const team = battle[battle.side];
  const card = activeBattleCard(team);
  team.turn++;
  card.shield = 0;
  for (const dot of card.dots) {
    const lost = dealsCardDamage(card, dot.damage);
    battle.log.push(battleCardName(card) + ' took ' + formatCardDamage(lost) + ' damage from Rip.');
    dot.damage /= 2;
    dot.remaining--;
    if (!card.hp) break;
  }
  card.dots = card.dots.filter(dot => dot.remaining > 0);
  cardKnockout(battle, battle.side);
}

export function playCardMove(battle, moveIndex) {
  if (battle.winner) return false;
  const side = battle.side;
  const opponent = side === 'player' ? 'cpu' : 'player';
  const team = battle[side];
  const card = activeBattleCard(team);
  const target = activeBattleCard(battle[opponent]);
  const move = rosterCard(card).moves[moveIndex];

  if (card.stun > 0) {
    card.stun--;
    battle.log.push(battleCardName(card) + ' is stunned and misses a turn.');
  } else {
    if (!move || card.ready[moveIndex] > team.turn) return false;
    card.ready[moveIndex] = team.turn + move.reload + 1;
    const attack = Math.max(0, rosterCard(card).attack - (rosterCard(target).intimidates || 0));
    const damage = move.healthFraction ? target.hp * move.healthFraction
      : attack * (team.turn <= card.boostUntil ? card.boost : 1) * (move.multiplier || 0);
    const lost = dealsCardDamage(target, damage, move.pierces);
    battle.log.push(battleCardName(card) + ' used ' + move.name + (damage ? ' for ' + formatCardDamage(lost) + ' damage.' : '.'));
    if (move.shield) card.shield = move.shield;
    if (move.boost) {
      card.boost = move.boost;
      card.boostUntil = team.turn + move.boostTurns;
    }
    if (!cardKnockout(battle, opponent)) {
      if (move.stun) {
        if (rosterCard(target).blocksStun) battle.log.push(battleCardName(target) + ' resisted the stun.');
        else target.stun = Math.max(target.stun, move.stun);
      }
      if (move.dot && lost > 0) {
        if (rosterCard(target).blocksDot) battle.log.push(battleCardName(target) + ' blocked Rip’s damage over time.');
        else target.dots.push({damage: damage / 2, remaining:move.dot});
      }
    }
  }
  if (!battle.winner) {
    battle.side = opponent;
    beginCardTurn(battle);
  }
  return true;
}

export function cardMoveWait(team, index) {
  return Math.max(0, activeBattleCard(team).ready[index] - team.turn);
}

export function isCardDeck(deck) {
  return Array.isArray(deck) && deck.length === 3 && new Set(deck).size === 3 &&
    deck.every(id => cardStarterCards.some(card => card.id === id));
}

export function switchPlayerCard(battle, index, opening = false) {
  if (battle.winner || battle.side !== 'player' || activeBattleCard(battle.player).stun ||
      index === battle.player.active || !(battle.player.cards[index]?.hp > 0)) return false;
  battle.player.active = index;
  battle.log.push(battleCardName(activeBattleCard(battle.player)) + ' switches in.');
  if (!opening) {
    battle.side = 'cpu';
    beginCardTurn(battle);
  }
  return true;
}
