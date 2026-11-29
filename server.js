'use strict';
// Serveur local Flip 7 : sert l'interface et relaie les actions entre les appareils.
// Aucune dépendance : uniquement Node.js. Lancement : node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Table } = require('./public/table.js');

const PORT = Number(process.env.PORT) || 7777;
const PUBLIC = path.join(__dirname, 'public');
const SAVE = path.join(__dirname, 'partie-en-cours.json');

// ---------- état (partagé avec le mode sans PC : voir public/table.js) ----------
let saved = null;
try { saved = JSON.parse(fs.readFileSync(SAVE, 'utf8')); console.log('Partie précédente restaurée.'); } catch (_) { /* pas de sauvegarde */ }
const table = new Table(saved);

let saveTimer = null;
function save() {
  if (saveTimer) return; // une écriture est déjà prévue
  saveTimer = setTimeout(() => { saveTimer = null; fs.writeFile(SAVE, JSON.stringify(table), () => {}); }, 300);
}

// ---------- connexions temps réel (Server-Sent Events) ----------
const clients = new Map(); // id de connexion -> réponse HTTP ouverte
let connSeq = 0;
function broadcast() {
  const data = 'data: ' + JSON.stringify(table.snapshot()) + '\n\n';
  for (const res of clients.values()) res.write(data);
  save();
}
table.onChange = broadcast;
setInterval(() => { for (const res of clients.values()) res.write(': ping\n\n'); }, 20000);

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

async function api(req, res, url) {
  const route = url.pathname.slice('/api/'.length);
  if (route === 'info') return sendJSON(res, 200, { mode: 'server', port: PORT, addresses: lanAddresses() });

  if (route === 'events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1500\n\n');
    const id = 'sse' + (++connSeq);
    clients.set(id, res);
    table.attach(id, url.searchParams.get('token'));
    req.on('close', () => { clients.delete(id); table.detach(id); });
    return;
  }

  if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Méthode non autorisée' });
  const body = await readBody(req);
  try {
    return sendJSON(res, 200, table.request(route, body, null));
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
