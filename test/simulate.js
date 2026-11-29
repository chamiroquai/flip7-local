'use strict';
// Simule des milliers de parties avec des joueurs automatiques pour vérifier le moteur.
const assert = require('assert');
const { Game } = require('../public/game');
let games = 0, rounds = 0, flip7 = 0;
for (let g = 0; g < 3000; g++) {
  const game = new Game();
  const n = 2 + (g % 8);
  for (let i = 0; i < n; i++) game.addPlayer('p' + i, 'J' + i);
  game.start();
  let steps = 0;
  while (game.phase !== 'gameOver') {
    assert(steps++ < 100000, 'boucle infinie');
    if (game.phase === 'roundEnd') { rounds++; if (game.lastRound.summary.some(s => s.flip7)) flip7++; game.nextRound(); continue; }
    const pd = game.pending;
    assert(pd, 'aucune action attendue en phase playing');
    const pl = game.p(pd.player);
    if (pd.kind === 'turn') {
      assert.strictEqual(pl.status, 'active');
      game.act(pl.id, { type: game.handValue(pl) > 20 + Math.random() * 15 ? 'stop' : 'hit' });
    } else {
      game.act(pl.id, { type: 'target', target: pd.choices[Math.floor(Math.random() * pd.choices.length)] });
    }
    // invariant : 94 cartes au total
    const total = game.deck.length + game.discard.length + game.players.reduce((s, x) => s + x.cards.length, 0)
      + game.stack.reduce((s, it) => s + (it.type === 'special' ? 1 : it.type === 'flip3' ? it.queued.length : 0), 0)
      + (game.pending && game.pending.kind === 'target' ? 1 : 0);
    assert.strictEqual(total, 94, 'cartes perdues ou dupliquées');
    for (const x of game.players) assert(x.cards.filter(c => c.kind === 'second').length <= 1, 'deux secondes chances');
    JSON.parse(JSON.stringify(game.publicState()));
  }
  const w = game.p(game.winner);
  assert(w.total >= 200);
  assert(game.players.every(x => x === w || x.total < w.total));
  games++;
}
console.log('OK', games, 'parties,', rounds, 'manches,', flip7, 'Flip 7');
