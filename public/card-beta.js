import {
  activeBattleCard, battleCardName, cardBattleRoster, cardMoveWait, cardStarterCards,
  createCardBattle, isCardDeck, playCardMove, rosterCard
} from './card-rules.js';

export function initCardBeta({element:$, getAccount, isOpen, request, showHome}) {
  const defaultDeck = cardStarterCards.slice(0, 3).map(card => card.id);
  const deckStorageKey = () => 'prehistoric-fights:card-deck:' + getAccount();
  let cardDeck = [...defaultDeck];
  let pendingReserve = null;
  let deckOwner = null;

  function loadCardDeck() {
    try {
      const saved = JSON.parse(localStorage.getItem(deckStorageKey()));
      if (isCardDeck(saved)) return saved;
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

  let room = null;
  let roomBusy = false;
  let roomRequest = 0;
  let onlineBattle = false;
  let roomActionPending = false;

  function updateRoom(next, openMatch=false) {
    const changed = room?.version !== next?.version || room?.code !== next?.code;
    room = next;
    const opponent = room?.players.find(name => name !== getAccount());
    $('cardRoomJoinControls').hidden = !!room;
    $('cardRoomDetails').hidden = !room;
    $('cardRoomCode').textContent = room?.code || '';
    $('cardRoomPlayers').textContent = room ? room.players.join(' · ') + ' (' + room.players.length + '/2)' : '';
    $('startCardRoom').hidden = !room || room.host !== getAccount() || (room.battle && !room.battle.winner);
    $('startCardRoom').disabled = !opponent;
    $('startCardRoom').textContent = room?.battle?.winner ? 'Rematch' : 'Start match';
    $('viewCardRoom').hidden = !room?.battle;

    if (room?.battle && (openMatch || (onlineBattle && changed))) {
      cardBattle = room.battle;
      onlineBattle = true;
      showCardBattle(true);
      renderCardBattle();
    } else if (!room?.battle && onlineBattle) {
      onlineBattle = false;
      cardBattle = null;
      showCardBattle(false);
      $('cardRoomNotice').textContent = 'The card room closed.';
    }
  }

  async function syncCardRoom() {
    if (!isOpen() || document.hidden || roomBusy) return;
    const owner = getAccount(), ticket = ++roomRequest;
    roomBusy = true;
    try {
      const {room:next} = await request('card-room');
      if (owner !== getAccount() || ticket !== roomRequest || !isOpen()) return;
      updateRoom(next, !!next?.battle && (!room?.battle || Boolean(room.battle.winner && !next.battle.winner)));
    } catch (error) {
      if (owner === getAccount() && ticket === roomRequest && isOpen()) $('cardRoomNotice').textContent = error.message;
    } finally {
      if (ticket === roomRequest) roomBusy = false;
    }
  }

  async function roomAction(action, data={}) {
    if (!isOpen() || roomActionPending) return;
    // Invalidate a pending refresh so it cannot overwrite a newer action.
    const owner = getAccount(), ticket = ++roomRequest;
    roomBusy = true;
    roomActionPending = true;
    $('cardRoomNotice').textContent = '';
    try {
      const {room:next} = await request('card-room',{action,code:room?.code,version:room?.version,...data});
      if (owner !== getAccount() || ticket !== roomRequest || !isOpen()) return;
      if (action === 'start') showHome();
      updateRoom(next, action === 'start' || action === 'move');
      if (action === 'leave') $('cardRoomNotice').textContent = 'Left the card room.';
    } catch (error) {
      if (owner === getAccount() && ticket === roomRequest && isOpen()) $('cardRoomNotice').textContent = error.message;
    } finally {
      if (ticket === roomRequest) {
        roomBusy = false;
        roomActionPending = false;
      }
    }
  }

  $('createCardRoom').onclick = () => roomAction('create',{deck:cardDeck});
  $('joinCardRoomForm').onsubmit = event => {
    event.preventDefault();
    roomAction('join',{code:$('joinCardRoomCode').value,deck:cardDeck});
  };
  $('startCardRoom').onclick = () => roomAction('start');
  $('leaveCardRoom').onclick = () => roomAction('leave');
  $('viewCardRoom').onclick = () => {showHome();updateRoom(room,true);};
  $('copyCardRoomCode').onclick = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      $('cardRoomNotice').textContent = 'Room code copied.';
    } catch {
      $('cardRoomNotice').textContent = 'Share this room code: ' + room.code;
    }
  };
  setInterval(syncCardRoom,1250);

  function renderCardBattle() {
    for (const side of ['player','cpu']) {
      const team = cardBattle[side];
      const teamName = side === 'player' ? 'Your team' : (onlineBattle ? 'Opponent team' : 'CPU team');
      $('opponentCardTeamTitle').textContent = onlineBattle ? room.players.find(name => name !== getAccount()) : 'CPU team';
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
    $('cardBattleStatus').textContent = winner ? (winner === 'player' ? 'You won the match!' : 'Your opponent won the match.') : (cardBattle.side === 'player' ? 'Your turn' : 'Opponent’s turn');
    const choices = $('cardBattleMoves');
    choices.replaceChildren();
    if (!winner && cardBattle.side === 'player') {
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
          if (!isOpen() || cardBattle.side !== 'player') return;
          if (onlineBattle) {
            roomAction('move',{move:index});
            return;
          }
          if (!playCardMove(cardBattle,index)) return;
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
    $('startCardBattle').hidden = onlineBattle || !winner;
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

  function startCpu() {
    if (!isOpen()) return;
    onlineBattle = false;
    const pool = cardStarterCards.map(card => card.id);
    const cpuDeck = cardDeck.map(() => pool.splice(Math.floor(Math.random() * pool.length),1)[0]);
    cardBattle = createCardBattle(cardDeck,cpuDeck);
    showCardBattle(true);
    renderCardBattle();
    $('cardBattleStatus').focus();
  }

  $('startCardBattle').onclick = startCpu;

  $('backToCardDeck').onclick = () => {
    onlineBattle = false;
    cardBattle = null;
    showCardBattle(false);
    $('startCardBattle').focus();
  };

  function open() {
    onlineBattle = false;
    pendingReserve = null;
    cardBattle = null;
    showCardBattle(false);
    if (deckOwner !== getAccount()) {
      deckOwner = getAccount();
      cardDeck = loadCardDeck();
    }
    $('deckCards').replaceChildren(...cardStarterCards.map(createStarterCard));
    renderCardDeck();
    syncCardRoom();
  }

  function clear() {
    roomRequest++;
    roomBusy = false;
    roomActionPending = false;
    onlineBattle = false;
    updateRoom(null);
    $('cardRoomNotice').textContent = '';
    pendingReserve = null;
    cardBattle = null;
    deckOwner = null;
    cardDeck = [...defaultDeck];
    for (const id of ['deckCards','cardBattleMoves','playerCardBattleTeam','cpuCardBattleTeam','cardBattleLog']) {
      $(id).replaceChildren();
    }
  }

  return {open, clear, startCpu};
}
