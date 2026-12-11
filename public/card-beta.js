export function initCardBeta({element:$, getAccount, isOpen}) {
  const cardStarterCards = [
    {id:'rahul', name:'Rahul Rex', biome:'Meckgraw Plains', rarity:'Common', stars:1},
    {id:'reddy', name:'Reddy Rex', biome:'Meckgraw Plains', rarity:'Common', stars:1},
    {id:'yaan', name:'Yaan Yex', biome:'Grapstine Glaciers', rarity:'Common', stars:1},
    {id:'milan', name:'Milan Mex', biome:'Grapstine Glaciers', rarity:'Common', stars:1}
  ];
  const defaultDeck = cardStarterCards.slice(0, 3).map(card => card.id);
  const deckStorageKey = () => 'prehistoric-fights:card-deck:' + getAccount();
  let cardDeck = [...defaultDeck];
  let pendingReserve = null;
  let deckOwner = null;

  function loadCardDeck() {
    try {
      const saved = JSON.parse(localStorage.getItem(deckStorageKey()));
      if (Array.isArray(saved) && saved.length === defaultDeck.length &&
          new Set(saved).size === defaultDeck.length &&
          saved.every(id => cardStarterCards.some(card => card.id === id))) return saved;
    } catch {
      // Deck building still works when browser storage is unavailable.
    }
    return [...defaultDeck];
  }

  function renderCardDeck(message) {
    $('deckCount').textContent = 'Your deck · ' + cardDeck.length + ' / ' + defaultDeck.length;
    $('deckInstructions').textContent = message || 'Select the reserve card to swap it in. Your first deck slot fights first.';
    for (const button of $('deckCards').querySelectorAll('[data-card]')) {
      const id = button.dataset.card;
      const inDeck = cardDeck.includes(id);
      const label = inDeck ? 'Deck slot ' + (cardDeck.indexOf(id) + 1) : 'Reserve';
      button.dataset.inDeck = String(inDeck);
      button.lastElementChild.textContent = label;
      const name = cardStarterCards.find(card => card.id === id).name;
      button.setAttribute('aria-label', name + ', ' + label);
      button.setAttribute('aria-pressed', String(pendingReserve === id));
    }
  }

  function chooseDeckCard(card) {
    if (!isOpen()) return;
    if (!cardDeck.includes(card.id)) {
      pendingReserve = pendingReserve === card.id ? null : card.id;
      renderCardDeck(pendingReserve ? 'Select the card you want to replace with ' + card.name + '.' : '');
      return;
    }
    if (!pendingReserve) {
      renderCardDeck();
      return;
    }
    const incoming = cardStarterCards.find(candidate => candidate.id === pendingReserve);
    cardDeck = cardDeck.map(id => id === card.id ? incoming.id : id);
    pendingReserve = null;
    let message = incoming.name + ' replaced ' + card.name + ' in your deck.';
    try {
      localStorage.setItem(deckStorageKey(), JSON.stringify(cardDeck));
    } catch {
      message += ' Your browser could not save this deck.';
    }
    renderCardDeck(message);
  }

  const cardBattleRoster = {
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

  function createCardBattle(playerDeck, cpuDeck) {
    const makeTeam = deck => ({
      active:0, turn:0,
      cards:deck.map(id => ({id, hp:cardBattleRoster[id].hp, ready:[0,0,0], stun:0, dots:[], shield:0, boostUntil:0, boost:1}))
    });
    const battle = {player:makeTeam(playerDeck), cpu:makeTeam(cpuDeck), side:'player', winner:null, log:[]};
    beginCardTurn(battle);
    return battle;
  }

  const activeBattleCard = team => team.cards[team.active];
  const rosterCard = card => cardBattleRoster[card.id];
  const battleCardName = card => cardStarterCards.find(starter => starter.id === card.id).name;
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
    team.active++;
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

  function playCardMove(battle, moveIndex) {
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

  function cardMoveWait(team, index) {
    return Math.max(0, activeBattleCard(team).ready[index] - team.turn);
  }

  let cardBattle = null;
  const cardReloadText = reload => reload ? reload + '-turn reload' : 'No reload';

  function createStarterCard(card) {
    const data = cardBattleRoster[card.id];
    const article = document.createElement('article');
    article.className = 'starter-card';
    article.innerHTML = `
      <header>
        <h2></h2>
        <div class="starter-card-meta">
          <span class="starter-card-stars"><span aria-hidden="true">★</span> <b></b></span>
          <span data-rarity></span>
        </div>
      </header>
      <img alt="" width="645" height="430" loading="lazy" decoding="async">
      <dl class="starter-card-stats">
        <div><dt>HP</dt><dd data-hp></dd></div>
        <div><dt>Attack</dt><dd data-attack></dd></div>
        <div><dt>Biome</dt><dd data-biome></dd></div>
      </dl>
      <div><h3>Passive</h3><p><strong></strong> <span></span></p></div>
      <div><h3>Moves</h3><ul></ul></div>
      <button type="button" class="deck-card"><span></span></button>`;
    const setText = (selector, value) => { article.querySelector(selector).textContent = value; };
    setText('h2', card.name);
    setText('.starter-card-stars b', card.stars + (card.stars === 1 ? ' star' : ' stars'));
    setText('[data-rarity]', card.rarity);
    const portrait = article.querySelector('img');
    const portraitPath = '/card-portraits/' + card.id;
    portrait.src = portraitPath + '.jpg';
    portrait.srcset = portraitPath + '.jpg 645w, ' + portraitPath + '-hd.jpg 1280w';
    portrait.sizes = '(max-width:590px) 90vw, (max-width:1060px) 43vw, 460px';
    setText('[data-hp]', data.hp.toLocaleString('en-US'));
    setText('[data-attack]', data.attack);
    setText('[data-biome]', card.biome);
    setText('p strong', data.passive + '.');
    setText('p span', data.passiveText);
    const moveList = article.querySelector('ul');
    for (const move of data.moves) {
      const item = document.createElement('li');
      item.innerHTML = '<div class="starter-move-header"><strong></strong><span class="starter-move-reload"></span></div><p></p>';
      item.querySelector('strong').textContent = move.name;
      item.querySelector('span').textContent = cardReloadText(move.reload);
      item.querySelector('p').textContent = move.text;
      moveList.append(item);
    }
    const button = article.querySelector('button');
    button.dataset.card = card.id;
    button.onclick = () => chooseDeckCard(card);
    return article;
  }

  function renderCardBattle() {
    for (const side of ['player','cpu']) {
      const team = cardBattle[side];
      const teamName = side === 'player' ? 'Your team' : 'CPU team';
      const bench = team.cards.map((card, index) => {
        const row = document.createElement('li');
        const name = document.createElement('strong');
        const status = document.createElement('span');
        const meter = document.createElement('progress');
        name.textContent = battleCardName(card);
        status.textContent = card.hp ? Math.ceil(card.hp) + '/' + rosterCard(card).hp + ' HP' : 'Knocked out';
        if (index === team.active) {
          row.className = 'card-battle-active';
          status.textContent += ' · Active';
        }
        meter.max = rosterCard(card).hp;
        meter.value = card.hp;
        meter.setAttribute('aria-label', name.textContent + ' health');
        row.append(name,status,meter);
        return row;
      });
      $(side + 'CardBattleTeam').replaceChildren(...bench);
      $(side + 'CardBattleTeam').setAttribute('aria-label', teamName);
    }
    const winner = cardBattle.winner;
    $('cardBattleStatus').textContent = winner ? (winner === 'player' ? 'You won the match!' : 'The CPU won the match.') : 'Your turn';
    const choices = $('cardBattleMoves');
    choices.replaceChildren();
    if (!winner) {
      const card = activeBattleCard(cardBattle.player);
      rosterCard(card).moves.forEach((move, index) => {
        const button = document.createElement('button');
        const name = document.createElement('strong');
        const detail = document.createElement('span');
        const wait = cardMoveWait(cardBattle.player, index);
        button.type = 'button';
        button.className = 'deck-card';
        button.disabled = wait > 0;
        name.textContent = move.name;
        detail.textContent = wait ? 'Ready in ' + wait + (wait === 1 ? ' turn' : ' turns') : move.text;
        button.append(name,detail);
        button.onclick = () => {
          if (!isOpen() || cardBattle.side !== 'player' || !playCardMove(cardBattle,index)) return;
          runCpuCardTurns();
          renderCardBattle();
          (choices.querySelector('button:not(:disabled)') || $('startCardBattle')).focus();
        };
        choices.append(button);
      });
    }
    const history = cardBattle.log.slice(-8).reverse().map(line => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    });
    $('cardBattleLog').replaceChildren(...history);
    $('startCardBattle').hidden = !winner;
  }

  function runCpuCardTurns() {
    while (!cardBattle.winner) {
      if (cardBattle.side === 'player' && !activeBattleCard(cardBattle.player).stun) return;
      if (cardBattle.side === 'player') {
        playCardMove(cardBattle, null);
        continue;
      }
      const team = cardBattle.cpu;
      const available = rosterCard(activeBattleCard(team)).moves
        .map((move,index) => ({move,index}))
        .filter(({index}) => !cardMoveWait(team,index));
      const attacks = available.filter(({move}) => !move.shield);
      const choices = Math.random() < 0.8 ? attacks : available;
      const choice = choices[Math.floor(Math.random() * choices.length)];
      playCardMove(cardBattle,choice.index);
    }
  }

  function showCardBattle(active) {
    $('cardDeckBuilder').hidden = active;
    $('cardBattle').hidden = !active;
    $('startCardBattle').hidden = false;
    $('startCardBattle').textContent = active ? 'Rematch' : 'Play CPU match';
  }

  $('startCardBattle').onclick = () => {
    if (!isOpen()) return;
    const pool = cardStarterCards.map(card => card.id);
    const cpuDeck = cardDeck.map(() => pool.splice(Math.floor(Math.random() * pool.length),1)[0]);
    cardBattle = createCardBattle(cardDeck,cpuDeck);
    showCardBattle(true);
    renderCardBattle();
    $('cardBattleStatus').focus();
  };

  $('backToCardDeck').onclick = () => {
    cardBattle = null;
    showCardBattle(false);
    $('startCardBattle').focus();
  };

  function open() {
    pendingReserve = null;
    cardBattle = null;
    showCardBattle(false);
    if (deckOwner !== getAccount()) {
      deckOwner = getAccount();
      cardDeck = loadCardDeck();
    }
    $('deckCards').replaceChildren(...cardStarterCards.map(createStarterCard));
    renderCardDeck();
  }

  function clear() {
    pendingReserve = null;
    cardBattle = null;
    deckOwner = null;
    cardDeck = [...defaultDeck];
    for (const id of ['deckCards','cardBattleMoves','playerCardBattleTeam','cpuCardBattleTeam','cardBattleLog']) {
      $(id).replaceChildren();
    }
  }

  return {open, clear};
}
