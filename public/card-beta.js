import {
  activeBattleCard, battleCardName, cardBattleRoster, cardMoveWait, cardStarterCards,
  createCardBattle, isCardDeck, playCardMove, rosterCard, switchPlayerCard
} from './card-rules.js';

export function initCardBeta({element:$, getAccount, isOpen, request, showHome}) {
  const emptyDeck = () => [null,null,null];
  const cardInfo = id => cardStarterCards.find(card => card.id === id);
  const deckStorageKey = () => 'prehistoric-fights:card-deck:' + getAccount();
  const difficultyNames = {buns:'Buns',aight:'Aight',goat:'Goat'};
  let cardDeck = emptyDeck();
  let deckOwner = null;
  let cardBattle = null;
  let cpuDifficulty = 'aight';
  let choosingOpener = false;
  const cpuRevealed = new Set();

  function makeElement(tag,text) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function cardPortrait(id,sizes) {
    const image = makeElement('img');
    const path = '/card-portraits/' + id;
    image.src = path + '.jpg';
    image.srcset = path + '.jpg 645w, ' + path + '-hd.jpg 1280w';
    image.sizes = sizes;
    image.alt = '';
    image.decoding = 'async';
    return image;
  }

  function compactStats(card) {
    const stats = cardBattleRoster[card.id];
    return card.stars + ' ★ · ' + stats.hp + ' HP · ' + stats.attack + ' ATK';
  }

  function loadCardDeck() {
    try {
      const saved = JSON.parse(localStorage.getItem(deckStorageKey()));
      if (Array.isArray(saved) && saved.length === 3) {
        const cards = saved.filter(id => id !== null);
        if (cards.every(id => cardInfo(id)) && new Set(cards).size === cards.length) return saved;
      }
    } catch {
      // The deck can still be built without browser storage.
    }
    return emptyDeck();
  }

  function renderCardDeck(message) {
    $('deckCount').textContent = 'Your deck · ' + cardDeck.filter(Boolean).length + ' / 3';
    $('deckInstructions').textContent = message || 'Add three cards. Tap a filled slot to remove its card.';
    $('cardDeckSlots').replaceChildren(...cardDeck.map((id,index) => {
      const button = makeElement('button');
      button.type = 'button';
      button.className = 'card-slot';
      button.disabled = !id;
      if (id) {
        const card = cardInfo(id);
        button.dataset.filled = 'true';
        button.append(cardPortrait(id,'175px'),makeElement('strong',card.name),
          makeElement('small',compactStats(card)),makeElement('small','Remove'));
        button.setAttribute('aria-label','Remove ' + cardInfo(id).name + ' from slot ' + (index + 1));
        button.onclick = () => {
          if (!isOpen()) return;
          cardDeck[index] = null;
          saveDeck();
          $('deckCards').querySelector('[data-card="' + id + '"]').focus();
        };
      } else {
        button.textContent = 'Empty slot ' + (index + 1);
      }
      return button;
    }));
    for (const button of $('deckCards').querySelectorAll('[data-card]')) {
      const id = button.dataset.card;
      const inDeck = cardDeck.includes(id);
      button.disabled = inDeck;
      button.lastElementChild.textContent = inDeck ? 'In deck' : '+ Add';
      button.setAttribute('aria-label',cardInfo(id).name + (inDeck ? ', in deck' : ', add to deck'));
    }
  }

  function saveDeck() {
    let message;
    try {
      localStorage.setItem(deckStorageKey(),JSON.stringify(cardDeck));
    } catch {
      message = 'This browser could not save your deck.';
    }
    renderCardDeck(message);
  }

  function createStarterCard(card) {
    const data = cardBattleRoster[card.id];
    const button = makeElement('button');
    const article = makeElement('article');
    const details = makeElement('dl');
    const passive = makeElement('p');
    const moves = makeElement('ul');
    const add = makeElement('button');
    article.className = 'starter-card';
    details.className = 'starter-card-stats';
    for (const [title,value] of [['HP',data.hp.toLocaleString('en-US')],['Attack',data.attack],['Biome',card.biome]]) {
      const stat = makeElement('div');
      stat.append(makeElement('dt',title),makeElement('dd',value));
      details.append(stat);
    }
    passive.append(makeElement('strong',data.passive + '. '),document.createTextNode(data.passiveText));
    for (const move of data.moves) {
      const row = makeElement('li');
      const header = makeElement('div');
      const reload = makeElement('span',move.reload ? move.reload + '-turn reload' : 'No reload');
      header.className = 'starter-move-header';
      reload.className = 'starter-move-reload';
      header.append(makeElement('strong',move.name),reload);
      row.append(header,makeElement('p',move.text));
      moves.append(row);
    }

    add.type = 'button';
    add.dataset.card = card.id;
    add.className = 'deck-card';
    add.append(makeElement('span'));
    article.append(makeElement('h2',card.name),
      makeElement('small',card.stars + ' ★ · ' + card.rarity),
      cardPortrait(card.id,'(max-width: 590px) 90vw, 310px'),
      details,makeElement('h3','Passive'),passive,makeElement('h3','Moves'),moves,add);
    article.onclick = () => {
      if (!isOpen() || cardDeck.includes(card.id)) return;
      const slot = cardDeck.indexOf(null);
      if (slot < 0) {
        renderCardDeck('Your deck is full. Remove a card from a slot first.');
        return;
      }
      cardDeck[slot] = card.id;
      saveDeck();
      $('cardDeckSlots').children[slot].focus();
    };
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
    if ((action === 'create' || action === 'join') && !isCardDeck(cardDeck)) {
      $('cardRoomNotice').textContent = 'Fill all three deck slots before entering a room.';
      return;
    }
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

  function battleFace(card) {
    if (!card) return makeElement('span','No active card');
    const face = makeElement('div');
    face.className = 'battle-card-face';
    const hp = rosterCard(card).hp;
    const meter = makeElement('progress');
    meter.max = hp;
    meter.value = card.hp;
    meter.setAttribute('aria-label','Health');
    face.append(cardPortrait(card.id,'180px'),makeElement('strong',battleCardName(card)),
      makeElement('small',Math.ceil(card.hp) + ' / ' + hp + ' HP'),meter);
    return face;
  }

  function renderHand(side) {
    const team = cardBattle[side];
    const player = side === 'player';
    $(side + 'CardBattleTeam').replaceChildren(...team.cards.map((card,index) => {
      const item = makeElement('li');
      const revealed = onlineBattle ? (index <= team.active || card.hp === 0) : cpuRevealed.has(index);
      if (!player && !revealed) {
        const back = makeElement('span','?');
        back.className = 'card-back';
        back.setAttribute('aria-label','Unrevealed card');
        item.append(back);
      } else if (!player) {
        item.append(battleFace(card));
      } else {
        const button = makeElement('button');
        button.type = 'button';
        button.append(cardPortrait(card.id,'95px'),makeElement('strong',battleCardName(card)),
          makeElement('small',card.hp > 0 ? Math.ceil(card.hp) + ' HP' : 'KO'));
        button.setAttribute('aria-pressed',String(index === team.active));
        button.setAttribute('aria-label',battleCardName(card) + (index === team.active ? ', active' : ', switch in'));
        button.disabled = onlineBattle || !!cardBattle.winner || cardBattle.side !== 'player' ||
          index === team.active || card.hp <= 0;
        button.onclick = () => {
          if (!isOpen() || onlineBattle || !switchPlayerCard(cardBattle,index,choosingOpener)) return;
          if (!choosingOpener) runCpuCardTurns();
          renderCardBattle();
          $('cardBattleStatus').focus();
        };
        item.append(button);
      }
      return item;
    }));
  }

  function renderCardBattle() {
    const selected = activeBattleCard(cardBattle.player);
    const opponent = activeBattleCard(cardBattle.cpu);
    const winner = cardBattle.winner;
    const ourTurn = !winner && cardBattle.side === 'player';
    renderHand('cpu');
    renderHand('player');
    $('activePlayerBattleCard').replaceChildren(battleFace(selected));
    $('activeCpuBattleCard').replaceChildren(battleFace(opponent));
    $('opponentCardTeamTitle').textContent = onlineBattle
      ? room.players.find(name => name !== getAccount()) : 'CPU · ' + difficultyNames[cpuDifficulty];
    const image = opponent ? '/card-portraits/' + opponent.id + '-hd.jpg' : '';
    $('cardArenaBackdrop').style.backgroundImage = image ? 'linear-gradient(#15151530,#151515aa), url("' + image + '")' : '';
    $('cardBattleStatus').textContent = winner ? (winner === 'player' ? 'Victory' : 'Defeat')
      : (ourTurn ? (choosingOpener && !onlineBattle ? 'Choose your opener or use a move' : 'Your turn') : 'Opponent’s turn');
    $('rematchCardCpu').hidden = onlineBattle || !winner;
    const choices = $('cardBattleMoves');
    choices.replaceChildren();
    if (selected) rosterCard(selected).moves.forEach((move,index) => {
      const button = makeElement('button');
      const wait = cardMoveWait(cardBattle.player,index);
      button.type = 'button';
      button.disabled = !ourTurn || wait > 0;
      button.append(makeElement('strong',move.name),
        makeElement('small',wait ? 'Ready in ' + wait + (wait === 1 ? ' turn' : ' turns') : move.text));
      button.onclick = () => {
        if (!isOpen() || cardBattle.winner || cardBattle.side !== 'player') return;
        if (onlineBattle) {
          roomAction('move',{move:index});
          return;
        }
        if (!playCardMove(cardBattle,index)) return;
        choosingOpener = false;
        runCpuCardTurns();
        renderCardBattle();
        (choices.querySelector('button:not(:disabled)') || $('cardBattleStatus')).focus();
      };
      choices.append(button);
    });
    $('cardBattleLog').replaceChildren(...cardBattle.log.slice(-8).reverse().map(line => makeElement('li',line)));
  }

  function chooseCpuMove(battle) {
    const team = battle.cpu;
    const card = activeBattleCard(team);
    const opponent = activeBattleCard(battle.player);
    const moves = rosterCard(card).moves.map((move,index) => ({move,index}))
      .filter(({index}) => !cardMoveWait(team,index));
    if (cpuDifficulty === 'buns' && Math.random() < .72) return 0;
    if (cpuDifficulty !== 'goat') {
      const attacks = moves.filter(({move}) => !move.shield);
      const pool = Math.random() < .86 ? attacks : moves;
      return pool[Math.floor(Math.random() * pool.length)].index;
    }
    const attack = Math.max(0,rosterCard(card).attack - (rosterCard(opponent).intimidates || 0));
    function score(move) {
      const damage = move.healthFraction ? opponent.hp * move.healthFraction : attack * (move.multiplier || 0);
      const shield = move.pierces ? 0 : opponent.shield;
      return damage * (1 - shield) + (rosterCard(opponent).blocksStun ? 0 : 42 * (move.stun || 0))
        + (rosterCard(opponent).blocksDot ? 0 : 13 * (move.dot || 0)) + (move.boost ? 30 : 0);
    }
    return moves.reduce((best,entry) => score(entry.move) > score(best.move) ? entry : best).index;
  }

  function runCpuCardTurns() {
    while (!cardBattle.winner) {
      if (cardBattle.side === 'player') {
        if (!activeBattleCard(cardBattle.player).stun) return;
        playCardMove(cardBattle,null);
      } else {
        const card = activeBattleCard(cardBattle.cpu);
        if (!card.stun) cpuRevealed.add(cardBattle.cpu.active);
        playCardMove(cardBattle,card.stun ? null : chooseCpuMove(cardBattle));
      }
    }
  }

  function showCardBattle(active) {
    $('cardGameHeader').hidden = active;
    $('cardDeckBuilder').hidden = active;
    $('cardCpuSetup').hidden = true;
    $('cardBattle').hidden = !active;
    $('startCardBattle').hidden = active;
  }

  function goHome() {
    onlineBattle = false;
    cardBattle = null;
    showCardBattle(false);
    renderCardDeck();
  }

  function startCpu() {
    if (!isOpen()) return;
    if (!isCardDeck(cardDeck)) {
      goHome();
      renderCardDeck('Add three cards before starting a CPU battle.');
      $('deckCount').scrollIntoView({block:'nearest'});
      return;
    }
    onlineBattle = false;
    cardBattle = null;
    $('cardGameHeader').hidden = false;
    $('cardBattle').hidden = true;
    $('cardDeckBuilder').hidden = true;
    $('cardCpuSetup').hidden = false;
    $('startCardBattle').hidden = true;
    $('cardCpuSetupTitle').focus();
  }

  for (const button of $('cardCpuSetup').querySelectorAll('[data-card-difficulty]')) {
    button.onclick = () => {
      if (!isOpen() || !isCardDeck(cardDeck)) return;
      cpuDifficulty = button.dataset.cardDifficulty;
      const pool = cardStarterCards.map(card => card.id);
      const cpuDeck = cardDeck.map(() => pool.splice(Math.floor(Math.random() * pool.length),1)[0]);
      cardBattle = createCardBattle(cardDeck,cpuDeck);
      choosingOpener = true;
      cpuRevealed.clear();
      showCardBattle(true);
      renderCardBattle();
      $('cardBattleStatus').focus();
    };
  }
  $('startCardBattle').onclick = startCpu;
  $('rematchCardCpu').onclick = startCpu;
  $('backToCardDeck').onclick = $('backToCardSetupDeck').onclick = () => {
    goHome();
    $('startCardBattle').focus();
  };

  function open() {
    if (deckOwner !== getAccount()) {
      deckOwner = getAccount();
      cardDeck = loadCardDeck();
    }
    $('deckCards').replaceChildren(...cardStarterCards.map(createStarterCard));
    goHome();
    syncCardRoom();
  }

  function clear() {
    roomRequest++;
    roomBusy = false;
    roomActionPending = false;
    onlineBattle = false;
    updateRoom(null);
    $('cardRoomNotice').textContent = '';
    cardBattle = null;
    deckOwner = null;
    cardDeck = emptyDeck();
    for (const id of ['deckCards','cardDeckSlots','cardBattleMoves','playerCardBattleTeam','cpuCardBattleTeam','cardBattleLog','activeCpuBattleCard','activePlayerBattleCard']) {
      $(id).replaceChildren();
    }
  }

  return {open, clear, startCpu, goHome};
}
