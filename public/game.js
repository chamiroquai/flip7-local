// Moteur de règles de Flip 7 (aucune dépendance).
// Utilisé à la fois par le serveur PC (Node.js) et, en mode sans PC, par le navigateur de l'appareil hôte.
(function () {
'use strict';

const WIN_SCORE = 200;
const FLIP7_BONUS = 15;

function buildDeck() {
  const cards = [];
  let id = 0;
  const add = (kind, value) => cards.push({ id: id++, kind, value });
  add('number', 0);
  for (let v = 1; v <= 12; v++) for (let i = 0; i < v; i++) add('number', v);
  for (const v of [2, 4, 6, 8, 10]) add('plus', v);
  add('x2', 2);
  for (let i = 0; i < 3; i++) { add('stop', 0); add('three', 0); add('second', 0); }
  return cards; // 79 + 6 + 9 = 94 cartes
}

function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const CARD_NAMES = {
  stop: 'Stop', three: 'Trois à la suite', second: 'Seconde Chance', x2: 'Bonus ×2',
};
function cardLabel(c) {
  if (c.kind === 'number') return String(c.value);
  if (c.kind === 'plus') return '+' + c.value;
  return CARD_NAMES[c.kind];
}

class Game {
  constructor(saved, rng = Math.random) {
    this.rng = rng;
    if (saved) { Object.assign(this, saved); this.rng = rng; return; }
    this.phase = 'lobby'; // lobby | playing | roundEnd | gameOver
    this.players = [];
    this.deck = [];
    this.discard = [];
    this.dealer = 0;
    this.turn = 0;
    this.round = 0;
    this.stack = [];
    this.pending = null;
    this.log = [];
    this.lastRound = null;
    this.winner = null;
    this.version = 0;
  }

  toJSON() {
    const o = Object.assign({}, this);
    delete o.rng;
    return o;
  }

  // ---------- utilitaires ----------
  say(text) {
    this.log.push({ n: this.version, text });
    if (this.log.length > 60) this.log.splice(0, this.log.length - 60);
  }
  p(id) { return this.players.find(x => x.id === id); }
  name(id) { const x = this.p(id); return x ? x.name : '?'; }
  active() { return this.players.filter(x => x.status === 'active'); }
  numbers(pl) { return pl.cards.filter(c => c.kind === 'number'); }
  hasSecond(pl) { return pl.cards.some(c => c.kind === 'second'); }

  draw() {
    if (this.deck.length === 0) {
      if (this.discard.length === 0) return null;
      this.deck = shuffle(this.discard, this.rng);
      this.discard = [];
      this.say('La pioche est vide : la défausse est mélangée pour former une nouvelle pioche.');
    }
    return this.deck.pop();
  }

  // ---------- salon ----------
  addPlayer(id, name) {
    if (this.phase !== 'lobby' && this.phase !== 'gameOver') throw new Error('Une partie est en cours : attends la fin, ou reprends la place d\'un joueur déconnecté.');
    if (this.players.length >= 18) throw new Error('18 joueurs maximum.');
    this.players.push({ id, name, total: 0, cards: [], status: 'out', roundScore: 0 });
    this.say(name + ' rejoint la table.');
    this.version++;
  }
  removePlayer(id) {
    if (this.phase !== 'lobby' && this.phase !== 'gameOver') throw new Error('Impossible pendant une partie.');
    const pl = this.p(id);
    this.players = this.players.filter(x => x.id !== id);
    if (pl) this.say(pl.name + ' quitte la table.');
    this.version++;
  }

  start() {
    if (this.phase !== 'lobby' && this.phase !== 'gameOver') throw new Error('Partie déjà en cours.');
    if (this.players.length < 2) throw new Error('Il faut au moins 2 joueurs.');
    for (const pl of this.players) { pl.total = 0; pl.cards = []; pl.status = 'out'; pl.roundScore = 0; }
    this.deck = shuffle(buildDeck(), this.rng);
    this.discard = [];
    this.round = 0;
    this.winner = null;
    this.lastRound = null;
    this.dealer = Math.floor(this.rng() * this.players.length);
    this.say('Nouvelle partie ! ' + this.players[this.dealer].name + ' est tiré au sort comme Donneur.');
    this.startRound();
  }

  startRound() {
    this.flash = null;
    this.round++;
    this.phase = 'playing';
    this.stack = [];
    this.pending = null;
    for (const pl of this.players) { pl.cards = []; pl.status = 'active'; pl.roundScore = 0; pl.flip7 = false; }
    this.turn = (this.dealer + 1) % this.players.length;
    this.say('— Manche ' + this.round + ' — Donneur : ' + this.players[this.dealer].name + '.');
    this.advance();
  }

  nextRound() {
    if (this.phase !== 'roundEnd') throw new Error('La manche n\'est pas terminée.');
    this.dealer = (this.dealer + 1) % this.players.length;
    this.startRound();
  }

  // ---------- actions des joueurs ----------
  // actorId : joueur qui clique ; onBehalf autorisé si le joueur attendu est déconnecté (géré par le serveur)
  act(playerId, action) {
    this.flash = null;
    const pend = this.pending;
    if (this.phase !== 'playing' || !pend) throw new Error('Aucune action attendue.');
    if (pend.player !== playerId) throw new Error('Ce n\'est pas à ce joueur de jouer.');
    const pl = this.p(playerId);
    if (pend.kind === 'turn') {
      if (action.type === 'stop') {
        pl.status = 'stopped';
        this.say(pl.name + ' dit STOP avec ' + this.handValue(pl) + ' points.');
        this.pending = null;
        this.turn = (this.players.indexOf(pl) + 1) % this.players.length;
      } else if (action.type === 'hit') {
        this.pending = null;
        this.turn = (this.players.indexOf(pl) + 1) % this.players.length;
        const card = this.draw();
        if (!card) { this.say('Plus aucune carte disponible.'); this.endRound(); return; }
        this.receive(pl, card, null);
      } else throw new Error('Action inconnue.');
    } else if (pend.kind === 'target') {
      if (action.type !== 'target' || !pend.choices.includes(action.target)) throw new Error('Cible invalide.');
      this.pending = null;
      this.applyOn(pend.player, pend.card, action.target);
    }
    this.advance();
  }

  // Un joueur reçoit une carte. flip3 = élément "trois à la suite" en cours, ou null.
  receive(pl, card, flip3) {
    const label = cardLabel(card);
    if (card.kind === 'number') {
      const dup = this.numbers(pl).some(c => c.value === card.value);
      if (dup) {
        if (this.hasSecond(pl)) {
          const sc = pl.cards.find(c => c.kind === 'second');
          pl.cards = pl.cards.filter(c => c !== sc);
          this.discard.push(sc, card);
          this.say(pl.name + ' reçoit un deuxième ' + label + ' mais sa Seconde Chance le sauve !');
          this.flash = { player: pl.id, type: 'saved', v: this.version };
          return;
        }
        pl.cards.push(card);
        pl.status = 'busted';
        this.say(pl.name + ' reçoit un deuxième ' + label + ' et SAUTE !');
        this.flash = { player: pl.id, type: 'bust', v: this.version };
        return;
      }
      pl.cards.push(card);
      this.say(pl.name + ' reçoit ' + label + '.');
      if (this.numbers(pl).length >= 7) {
        pl.flip7 = true;
        this.say('FLIP 7 pour ' + pl.name + ' ! La manche s\'arrête pour tout le monde.');
        this.flash = { player: pl.id, type: 'flip7', v: this.version };
        this.endRound();
      }
      return;
    }
    if (card.kind === 'plus' || card.kind === 'x2') {
      pl.cards.push(card);
      this.say(pl.name + ' reçoit le bonus ' + label + '.');
      return;
    }
    // Cartes spéciales
    this.say(pl.name + ' révèle la carte ' + label + '.');
    if (flip3 && card.kind !== 'second') {
      // Appliquée seulement après les 3 cartes (ou après avoir sauté)
      flip3.queued.push(card);
      return;
    }
    // Seconde Chance : appliquée tout de suite (même pendant Trois à la suite, pour pouvoir servir)
    this.stack.push({ type: 'special', by: pl.id, card });
  }

  // ---------- résolution ----------
  advance() {
    let guard = 0;
    while (this.phase === 'playing' && !this.pending && guard++ < 1000) {
      if (this.stack.length) { this.step(this.stack[this.stack.length - 1]); continue; }
      const act = this.active();
      if (act.length === 0) { this.endRound(); break; }
      // prochain joueur encore dans la manche, dans l'ordre à partir de this.turn
      for (let i = 0; i < this.players.length; i++) {
        const idx = (this.turn + i) % this.players.length;
        if (this.players[idx].status === 'active') {
          this.turn = idx;
          this.pending = { kind: 'turn', player: this.players[idx].id };
          break;
        }
      }
    }
    this.version++;
  }

  step(item) {
    if (item.type === 'flip3') {
      const t = this.p(item.target);
      if (t.status !== 'active' || item.remaining === 0) {
        this.stack.pop();
        // cartes spéciales mises de côté : appliquées maintenant, dans l'ordre
        for (let i = item.queued.length - 1; i >= 0; i--) this.stack.push({ type: 'special', by: t.id, card: item.queued[i] });
        return;
      }
      item.remaining--;
      const card = this.draw();
      if (!card) { this.say('Plus aucune carte disponible.'); this.endRound(); return; }
      this.receive(t, card, item);
      return;
    }
    if (item.type === 'special') {
      this.stack.pop();
      const by = this.p(item.by);
      const card = item.card;
      if (card.kind === 'second') {
        if (by.status === 'active' && !this.hasSecond(by)) {
          by.cards.push(card);
          this.say(by.name + ' garde sa Seconde Chance.');
          return;
        }
        const choices = this.active().filter(x => x.id !== by.id && !this.hasSecond(x)).map(x => x.id);
        if (choices.length === 0) { this.discard.push(card); this.say('La Seconde Chance est défaussée (personne ne peut la recevoir).'); return; }
        if (choices.length === 1) { this.applyOn(by.id, card, choices[0]); return; }
        this.pending = { kind: 'target', player: by.id, card, choices };
        return;
      }
      // Stop ou Trois à la suite : cible un joueur encore dans la manche (soi-même compris)
      const choices = this.active().map(x => x.id);
      if (choices.length === 0) { this.discard.push(card); this.say('La carte ' + cardLabel(card) + ' est défaussée (plus personne dans la manche).'); return; }
      if (choices.length === 1) { this.applyOn(by.id, card, choices[0]); return; }
      this.pending = { kind: 'target', player: by.id, card, choices };
    }
  }

  applyOn(byId, card, targetId) {
    const t = this.p(targetId);
    const byName = this.name(byId);
    const who = byId === targetId ? 'lui-même' : t.name;
    if (card.kind === 'second') {
      t.cards.push(card);
      this.say(byName + ' donne sa Seconde Chance à ' + t.name + '.');
    } else if (card.kind === 'stop') {
      this.discard.push(card);
      t.status = 'stopped';
      this.say(byName + ' joue Stop sur ' + who + ' : ' + t.name + ' sort de la manche avec ' + this.handValue(t) + ' points.');
    } else if (card.kind === 'three') {
      this.discard.push(card);
      this.say(byName + ' joue Trois à la suite sur ' + who + '.');
      this.stack.push({ type: 'flip3', target: t.id, remaining: 3, queued: [] });
    }
  }

  handValue(pl) {
    if (pl.status === 'busted') return 0;
    let sum = this.numbers(pl).reduce((s, c) => s + c.value, 0);
    if (pl.cards.some(c => c.kind === 'x2')) sum *= 2;
    sum += pl.cards.filter(c => c.kind === 'plus').reduce((s, c) => s + c.value, 0);
    if (pl.flip7) sum += FLIP7_BONUS;
    return sum;
  }

  endRound() {
    if (this.phase !== 'playing') return;
    // cartes spéciales en attente : défaussées
    for (const it of this.stack) {
      if (it.type === 'special') this.discard.push(it.card);
      if (it.type === 'flip3') this.discard.push(...it.queued);
    }
    if (this.pending && this.pending.kind === 'target') this.discard.push(this.pending.card);
    this.stack = [];
    this.pending = null;
    const summary = [];
    for (const pl of this.players) {
      pl.roundScore = this.handValue(pl);
      pl.total += pl.roundScore;
      summary.push({ id: pl.id, name: pl.name, score: pl.roundScore, total: pl.total, status: pl.status, flip7: !!pl.flip7, cards: pl.cards.slice() });
    }
    this.lastRound = { round: this.round, summary };
    this.say('Fin de la manche ' + this.round + '. ' + summary.map(s => s.name + ' +' + s.score).join(', ') + '.');
    for (const pl of this.players) { this.discard.push(...pl.cards); pl.cards = []; }
    // fin de partie ?
    const max = Math.max(...this.players.map(x => x.total));
    if (max >= WIN_SCORE) {
      const top = this.players.filter(x => x.total === max);
      if (top.length === 1) {
        this.phase = 'gameOver';
        this.winner = top[0].id;
        this.say(top[0].name + ' remporte la partie avec ' + max + ' points !');
        return;
      }
      this.say('Égalité à ' + max + ' points : une manche de plus pour départager !');
    }
    this.phase = 'roundEnd';
  }

  resetToLobby() {
    this.phase = 'lobby';
    for (const pl of this.players) { pl.total = 0; pl.cards = []; pl.status = 'out'; pl.roundScore = 0; }
    this.stack = []; this.pending = null; this.deck = []; this.discard = []; this.lastRound = null; this.winner = null; this.round = 0;
    this.say('Retour au salon.');
    this.version++;
  }

  // Ce qui est envoyé aux appareils (tout est public dans Flip 7, sauf l'ordre de la pioche)
  publicState() {
    const seen = {};
    for (let v = 0; v <= 12; v++) seen[v] = 0;
    const visible = this.discard.concat(...this.players.map(x => x.cards));
    for (const c of visible) if (c.kind === 'number') seen[c.value]++;
    return {
      phase: this.phase,
      round: this.round,
      dealer: this.players[this.dealer] ? this.players[this.dealer].id : null,
      players: this.players.map(x => ({
        id: x.id, name: x.name, total: x.total, cards: x.cards, status: x.status,
        roundScore: x.roundScore, value: this.phase === 'playing' ? this.handValue(x) : x.roundScore, flip7: !!x.flip7,
      })),
      pending: this.pending,
      flip3: this.stack.filter(i => i.type === 'flip3').map(i => ({ target: i.target, remaining: i.remaining })),
      deckCount: this.deck.length,
      discardCount: this.discard.length,
      seen,
      log: this.log.slice(-25),
      lastRound: this.lastRound,
      winner: this.winner,
      flash: this.flash || null,
      version: this.version,
      winScore: WIN_SCORE,
    };
  }
}

const api = { Game, buildDeck, shuffle, cardLabel, WIN_SCORE };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else window.Flip7Game = api;
})();
