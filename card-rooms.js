import {randomBytes, randomInt} from 'node:crypto';
import {activeBattleCard,createCardBattle,isCardDeck,playCardMove} from './public/card-rules.js';

const ROOM_TTL = 2 * 60 * 60 * 1000;

export function createCardRooms({now=Date.now}={}) {
  const rooms = new Map();
  const memberships = new Map();

  function close(room) {
    rooms.delete(room.code);
    for (const player of room.players) memberships.delete(player.name);
  }

  function leave(name) {
    const room = rooms.get(memberships.get(name));
    if (!room) return;
    if (room.host === name || room.battle) {
      close(room);
      return;
    }
    room.players = room.players.filter(player => player.name !== name);
    memberships.delete(name);
    touch(room);
  }

  function touch(room) {
    room.version++;
    room.updatedAt = now();
  }

  function snapshot(room, name) {
    if (!room) return {room:null};
    let battle = room.battle;
    if (battle && room.sides.cpu === name) {
      const reverse = side => side === null ? null : side === 'player' ? 'cpu' : 'player';
      battle = {...battle,player:battle.cpu,cpu:battle.player,side:reverse(battle.side),winner:reverse(battle.winner)};
    }
    return {room:{
      code:room.code,host:room.host,version:room.version,
      players:room.players.map(player => player.name),
      battle:battle ? {...battle,log:battle.log.slice(-8)} : null
    }};
  }

  function handle(name, input, fail) {
    for (const room of rooms.values()) if (now() - room.updatedAt > ROOM_TTL) close(room);
    let room = rooms.get(memberships.get(name));
    if (!input) return snapshot(room,name);
    const {action, deck, version, move} = input;
    const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';

    if (action === 'create' || action === 'join') {
      if (room) return snapshot(room,name);
      if (!isCardDeck(deck)) fail('Choose a valid three-card deck.',400);
      if (action === 'create') {
        if (rooms.size >= 500) fail('Card rooms are full. Try again soon.',503);
        let key;
        do key = randomBytes(3).toString('hex').toUpperCase(); while (rooms.has(key));
        room = {code:key,host:name,players:[],battle:null,version:0,updatedAt:now()};
        rooms.set(key,room);
      } else {
        room = rooms.get(code);
        if (!room) fail('Card room unavailable.',404);
        if (room.players.length !== 1 || room.battle) fail('This card room is full.',409);
      }
      room.players.push({name,deck:[...deck]});
      memberships.set(name,room.code);
      touch(room);
      return snapshot(room,name);
    }

    if (!['leave','start','move'].includes(action)) fail('Unknown card room action.',400);
    if (!room || room.code !== code) fail('Card room unavailable.',404);
    if (action === 'leave') {
      leave(name);
      return {room:null};
    }
    if (version !== room.version) fail('The match changed. Try again.',409);
    if (action === 'start') {
      if (room.host !== name) fail('Only the host can start.',403);
      if (room.players.length !== 2 || (room.battle && !room.battle.winner)) {
        fail('Wait for two players and for the current match to end.',409);
      }
      const first = randomInt(2);
      const a = room.players[first], b = room.players[1-first];
      room.sides = {player:a.name,cpu:b.name};
      room.battle = createCardBattle(a.deck,b.deck);
    } else {
      const battle = room.battle;
      if (!battle || battle.winner) fail('There is no active card match.',409);
      if (room.sides[battle.side] !== name) fail('It is your opponent’s turn.',409);
      if (!Number.isInteger(move) || move < 0 || move > 2 || !playCardMove(battle,move)) {
        fail('That move is unavailable.',409);
      }
      while (!battle.winner && activeBattleCard(battle[battle.side]).stun > 0) playCardMove(battle,null);
      if (battle.log.length > 20) battle.log.splice(0,battle.log.length-20);
    }
    touch(room);
    return snapshot(room,name);
  }

  return {handle,leave};
}
