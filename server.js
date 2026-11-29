'use strict';
// Serveur local Flip 7 : sert l'interface et relaie les actions entre les appareils.
// Aucune dépendance : uniquement Node.js. Lancement : node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { Game } = require('./game');

const PORT = Number(process.env.PORT) || 7777;
const PUBLIC = path.join(__dirname, 'public');
const SAVE = path.join(__dirname, 'partie-en-cours.json');

// ---------- état ----------
let game = new Game();
let tokens = {}; // jeton secret -> id joueur
let chat = [];   // derniers messages du chat
let chatSeq = 0;
const lastChat = {}; // anti-envoi en rafale
try {
  const saved = JSON.parse(fs.readFileSync(SAVE, 'utf8'));
  game = new Game(saved.game);
  tokens = saved.tokens || {};
  chat = saved.chat || [];
  chatSeq = chat.length ? chat[chat.length - 1].id : 0;
  if (game.phase === 'gameOver') game.resetToLobby();
  console.log('Partie précédente restaurée.');
} catch (_) { /* pas de sauvegarde */ }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(SAVE, JSON.stringify({ game, tokens, chat }), () => {});
  }, 300);
}

// ---------- connexions temps réel (Server-Sent Events) ----------
const clients = new Set(); // { res, playerId }
function connectedIds() {
  const s = new Set();
  for (const c of clients) if (c.playerId) s.add(c.playerId);
  return s;
}
function snapshot() {
  const st = game.publicState();
  const on = connectedIds();
  for (const p of st.players) p.connected = on.has(p.id);
  st.host = game.players[0] ? game.players[0].id : null;
  st.chat = chat;
  return st;
}
function broadcast() {
  const data = 'data: ' + JSON.stringify(snapshot()) + '\n\n';
  for (const c of clients) c.res.write(data);
  save();
}
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 20000);

// ---------- adresses du PC sur le réseau ----------
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  // les adresses de box classiques en premier
  return out.sort((a, b) => score(b) - score(a));
  function score(ip) { return ip.startsWith('192.168.') ? 3 : ip.startsWith('10.') ? 2 : ip.startsWith('172.') ? 1 : 0; }
}

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function sendJSON(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', d => { b += d; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
  });
}

function playerFromToken(t) { return t && tokens[t] && game.p(tokens[t]) ? tokens[t] : null; }

async function api(req, res, url) {
  const route = url.pathname;
  if (route === '/api/info') return sendJSON(res, 200, { port: PORT, addresses: lanAddresses() });

  if (route === '/api/events') {
    const pid = playerFromToken(url.searchParams.get('token'));
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1500\n\n');
    const c = { res, playerId: pid };
    clients.add(c);
    broadcast();
    req.on('close', () => { clients.delete(c); broadcast(); });
    return;
  }

  if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Méthode non autorisée' });
  const body = await readBody(req);
  const me = playerFromToken(body.token);

  try {
    switch (route) {
      case '/api/join': {
        if (me) return sendJSON(res, 200, { token: body.token, playerId: me });
        const name = String(body.name || '').trim().slice(0, 16);
        if (!name) throw new Error('Choisis un prénom.');
        const existing = game.players.find(x => x.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          // reprendre la place d'un joueur déconnecté (téléphone changé, cache vidé…)
          if (connectedIds().has(existing.id)) throw new Error('Ce prénom est déjà utilisé à la table.');
          for (const [t, id] of Object.entries(tokens)) if (id === existing.id) delete tokens[t];
          const token = crypto.randomBytes(16).toString('hex');
          tokens[token] = existing.id;
          broadcast();
          return sendJSON(res, 200, { token, playerId: existing.id });
        }
        const id = crypto.randomBytes(6).toString('hex');
        game.addPlayer(id, name);
        const token = crypto.randomBytes(16).toString('hex');
        tokens[token] = id;
        broadcast();
        return sendJSON(res, 200, { token, playerId: id });
      }
      case '/api/leave': {
        if (!me) throw new Error('Joueur inconnu.');
        game.removePlayer(me);
        delete tokens[body.token];
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      case '/api/kick': {
        if (!me) throw new Error('Joueur inconnu.');
        if (connectedIds().has(body.playerId)) throw new Error('Ce joueur est connecté.');
        game.removePlayer(body.playerId);
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      case '/api/start': {
        if (!me) throw new Error('Rejoins d\'abord la table.');
        game.start();
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      case '/api/next': {
        if (!me) throw new Error('Joueur inconnu.');
        if (game.phase === 'gameOver') game.start(); else game.nextRound();
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      case '/api/chat': {
        if (!me) throw new Error('Rejoins d\'abord la table.');
        const text = String(body.text || '').replace(/\s+/g, ' ').trim();
        if (!text) throw new Error('Message vide.');
        if ([...text].length > 120) throw new Error('Message trop long (120 caractères maximum).');
        const now = Date.now();
        if (lastChat[me] && now - lastChat[me] < 700) throw new Error('Doucement !');
        lastChat[me] = now;
        chat.push({ id: ++chatSeq, from: me, name: game.name(me), text, at: now });
        if (chat.length > 60) chat = chat.slice(-60);
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      case '/api/lobby': {
        if (!me) throw new Error('Joueur inconnu.');
        game.resetToLobby();
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      case '/api/action': {
        if (!me) throw new Error('Joueur inconnu.');
        const pend = game.pending;
        if (!pend) throw new Error('Aucune action attendue.');
        // on peut jouer à la place d'un joueur déconnecté pour ne pas bloquer la table
        if (pend.player !== me && connectedIds().has(pend.player)) throw new Error('Ce n\'est pas ton tour.');
        game.act(pend.player, body.action || {});
        broadcast();
        return sendJSON(res, 200, { ok: true });
      }
      default:
        return sendJSON(res, 404, { error: 'Inconnu' });
    }
  } catch (e) {
    return sendJSON(res, 400, { error: e.message });
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    api(req, res, url).catch(e => sendJSON(res, 400, { error: String(e.message || e) }));
    return;
  }
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (url.pathname === '/' ) file = path.join(PUBLIC, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Introuvable'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanAddresses();
  console.log('');
  console.log('  ===============================================');
  console.log('   FLIP 7 - serveur local démarré');
  console.log('  ===============================================');
  console.log('   Sur ce PC      : http://localhost:' + PORT);
  for (const ip of ips) console.log('   iPhone / iPad  : http://' + ip + ':' + PORT);
  console.log('');
  console.log('   Laisse cette fenêtre ouverte pendant la partie.');
  console.log('   Pour arrêter : ferme la fenêtre (ou Ctrl+C).');
  console.log('');
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log('Le port ' + PORT + ' est déjà utilisé : le jeu est sans doute déjà lancé dans une autre fenêtre.');
  else console.log('Erreur :', e.message);
});
