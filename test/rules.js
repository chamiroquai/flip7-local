'use strict';
// Scénarios précis des règles, avec une pioche préparée à l'avance.
const assert = require('assert');
const { Game } = require('../public/game');
const N = v => ({ kind: 'number', value: v }), P = v => ({ kind: 'plus', value: v });
const X2 = { kind: 'x2', value: 2 }, STOP = { kind: 'stop', value: 0 }, THREE = { kind: 'three', value: 0 }, SC = { kind: 'second', value: 0 };
let uid = 1000;
function setup(n, cards) {
  const g = new Game(null, () => 0); // Donneur = joueur 0, donc A=p1 joue en premier
  for (let i = 0; i < n; i++) g.addPlayer('p' + i, 'J' + i);
  g.start();
  g.deck = cards.map(c => Object.assign({ id: uid++ }, c)).reverse(); // pioche : premier élément tiré en premier
  return g;
}
const hit = (g) => g.act(g.pending.player, { type: 'hit' });
const stop = (g) => g.act(g.pending.player, { type: 'stop' });

// 1. Doublon = saute ; score calculé
{
  const g = setup(2, [N(5), N(3), N(5), N(7)]);
  assert.strictEqual(g.pending.player, 'p1');
  hit(g); hit(g);   // p1:5  p0:3
  hit(g);           // p1:5 -> saute
  assert.strictEqual(g.p('p1').status, 'busted');
  hit(g); stop(g);  // p0: 3,7 puis stop
  assert.strictEqual(g.phase, 'roundEnd');
  assert.strictEqual(g.p('p0').total, 10);
  assert.strictEqual(g.p('p1').total, 0);
}
// 2. Seconde chance sauve d'un doublon
{
  const g = setup(2, [SC, N(1), N(4), N(2), N(4), N(9)]);
  hit(g); // p1 garde SC
  assert(g.hasSecond(g.p('p1')));
  hit(g); hit(g); hit(g); hit(g); // p0:1, p1:4, p0:2, p1:4 -> sauvé
  assert.strictEqual(g.p('p1').status, 'active');
  assert(!g.hasSecond(g.p('p1')));
  assert.deepStrictEqual(g.numbers(g.p('p1')).map(c => c.value), [4]);
}
// 3. Score : x2 double les numéros, pas les bonus ; Flip 7 +15
{
  const g = setup(2, [N(1), N(0), N(2), STOP, N(3), N(4), X2, P(10), N(5), N(6), N(7)]);
  hit(g);               // p1:1
  hit(g);               // p0:0
  hit(g);               // p1:2
  hit(g);               // p0: Stop -> cible
  assert.strictEqual(g.pending.kind, 'target');
  g.act('p0', { type: 'target', target: 'p0' }); // p0 se stoppe lui-même (0 point)
  assert.strictEqual(g.p('p0').status, 'stopped');
  for (let i = 0; i < 7; i++) hit(g); // p1 : 3,4,x2,+10,5,6,7 => 7 numéros
  assert.strictEqual(g.phase, 'roundEnd');
  assert.strictEqual(g.p('p1').total, (1 + 2 + 3 + 4 + 5 + 6 + 7) * 2 + 10 + 15);
}
// 4. Trois à la suite : carte Stop révélée appliquée après les 3 cartes
{
  const g = setup(3, [THREE, N(8), STOP, N(9), N(10)]);
  hit(g); // p1 tire Trois à la suite
  g.act('p1', { type: 'target', target: 'p2' });
  // p2 reçoit 8, Stop (mis de côté), 9 ; puis choisit la cible du Stop
  assert.deepStrictEqual(g.numbers(g.p('p2')).map(c => c.value), [8, 9]);
  assert.strictEqual(g.pending.kind, 'target');
  assert.strictEqual(g.pending.player, 'p2');
  assert.strictEqual(g.pending.card.kind, 'stop');
  g.act('p2', { type: 'target', target: 'p1' });
  assert.strictEqual(g.p('p1').status, 'stopped');
  assert.strictEqual(g.pending.player, 'p2'); // c'est au tour de p2 (après p1)
}
// 5. Trois à la suite interrompu par un saut ; le Stop mis de côté vise un autre joueur
{
  const g = setup(3, [THREE, STOP, N(6), N(6), N(11)]);
  hit(g); g.act('p1', { type: 'target', target: 'p1' }); // p1 se cible
  // p1 reçoit Stop (de côté), 6, 6 -> saute. Le Stop doit viser un joueur actif (p0 ou p2)
  assert.strictEqual(g.p('p1').status, 'busted');
  assert.strictEqual(g.pending.kind, 'target');
  assert.deepStrictEqual(g.pending.choices.sort(), ['p0', 'p2']);
}
// 6. Deuxième Seconde Chance donnée à un autre joueur
{
  const g = setup(3, [SC, N(1), N(2), SC]);
  hit(g); hit(g); hit(g); // p1:SC p2:1 p0:2
  hit(g); // p1 tire une 2e SC -> choix entre p2 et p0
  assert.strictEqual(g.pending.kind, 'target');
  assert.deepStrictEqual(g.pending.choices.sort(), ['p0', 'p2']);
  g.act('p1', { type: 'target', target: 'p0' });
  assert(g.hasSecond(g.p('p0')));
}
// 7. Fin de partie à 200, égalité -> manche supplémentaire
{
  const g = setup(2, [N(10), N(10)]);
  g.p('p0').total = 190; g.p('p1').total = 190;
  hit(g); hit(g); stop(g); stop(g);
  assert.strictEqual(g.phase, 'roundEnd'); // égalité 200-200
  g.nextRound();
  g.deck = [N(3), N(5)].map(c => Object.assign({ id: uid++ }, c));
  hit(g); hit(g); stop(g); stop(g);
  assert.strictEqual(g.phase, 'gameOver');
}
console.log('OK : tous les scénarios de règles passent');
