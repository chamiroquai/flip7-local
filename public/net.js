// Couche réseau : la même interface pour les deux façons de jouer.
//  - mode PC     : le serveur Node.js du PC (requêtes HTTP + flux d'événements)
//  - mode sans PC : un appareil "hôte" fait tourner la table dans son navigateur,
//                   les autres s'y connectent en direct (WebRTC, via PeerJS).
(function () {
  'use strict';

  // ---------- Mode PC ----------
  function serverNet() {
    let es = null, onState = () => {}, onStatus = () => {}, token = '';
    function open() {
      if (es) es.close();
      es = new EventSource('api/events?token=' + encodeURIComponent(token));
      es.onmessage = e => { onStatus('online'); onState(JSON.parse(e.data)); };
      es.onerror = () => onStatus('offline');
    }
    return {
      mode: 'server',
      async request(route, body) {
        const r = await fetch('api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Erreur');
        return j;
      },
      subscribe(t) { token = t; open(); },
      wake() { if (!es || es.readyState === 2) open(); },
      set onState(f) { onState = f; }, set onStatus(f) { onStatus = f; },
    };
  }

  // ---------- Mode sans PC ----------
  const PEER_PREFIX = 'flip7-table-';
  function peerOptions() {
    // ?peer=hote:port permet d'utiliser un autre serveur de mise en relation (tests)
    const p = new URLSearchParams(location.search).get('peer');
    if (!p) return { debug: 0 };
    const [host, port] = p.split(':');
    return { host, port: Number(port) || 9000, path: '/', secure: false, debug: 0 };
  }

  function hostNet(room) {
    const { Table } = window.Flip7Table;
    const SAVE = 'flip7-host-save-' + room;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SAVE)); } catch (_) {}
    const table = new Table(saved);
    const conns = new Map();
    let onState = () => {}, onStatus = () => {};
    let peer = null, retry = null, saveTimer = null;

    table.onChange = () => {
      const st = table.snapshot();
      onState(st);
      for (const c of conns.values()) if (c.open) c.send({ t: 'state', state: st });
      // sauvegarde au plus tard 300 ms après le premier changement (jamais repoussée indéfiniment)
      if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; localStorage.setItem(SAVE, JSON.stringify(table)); }, 300);
    };

    function start() {
      clearTimeout(retry);
      if (peer) { try { peer.destroy(); } catch (_) {} }
      peer = new Peer(PEER_PREFIX + room, peerOptions());
      peer.on('open', () => onStatus('online'));
      peer.on('connection', conn => {
        conn.on('open', () => { conns.set(conn.connectionId, conn); });
        conn.on('data', msg => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.t === 'hello') table.attach(conn.connectionId, msg.token);
          if (msg.t === 'req') {
            let reply;
            try { reply = { t: 'res', id: msg.id, ok: table.request(String(msg.route), msg.body, conn.connectionId) }; }
            catch (e) { reply = { t: 'res', id: msg.id, error: e.message }; }
            conn.send(reply);
          }
        });
        const gone = () => { conns.delete(conn.connectionId); table.detach(conn.connectionId); };
        conn.on('close', gone);
        conn.on('error', gone);
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch (_) {} });
      peer.on('error', e => {
        // 'unavailable-id' : l'ancienne session de cet hôte n'est pas encore libérée, on réessaie
        onStatus(e.type === 'unavailable-id' ? 'Reprise de la partie… (quelques secondes)' : 'offline');
        if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
          clearTimeout(retry); retry = setTimeout(start, 3000);
        }
      });
    }
    start();

    return {
      mode: 'host', room,
      async request(route, body) { return table.request(route, body, 'local'); },
      subscribe(t) { table.attach('local', t); },
      wake() { if (!peer || peer.destroyed) start(); else if (peer.disconnected) { try { peer.reconnect(); } catch (_) { start(); } } },
      close() { clearTimeout(retry); for (const c of conns.values()) c.close(); if (peer) peer.destroy(); localStorage.removeItem(SAVE); },
      set onState(f) { onState = f; }, set onStatus(f) { onStatus = f; },
    };
  }

  function guestNet(room) {
    let onState = () => {}, onStatus = () => {};
    let peer = null, conn = null, token = '', retry = null, openTimer = null, seq = 0, closed = false;
    const waiting = new Map();

    function schedule(ms) { clearTimeout(retry); if (!closed) retry = setTimeout(connect, ms); }
    function connect() {
      clearTimeout(retry);
      if (!peer || peer.destroyed) {
        peer = new Peer(peerOptions());
        peer.on('open', connect);
        peer.on('disconnected', () => { try { peer.reconnect(); } catch (_) {} });
        peer.on('error', e => {
          onStatus(e.type === 'peer-unavailable' ? 'notfound' : 'offline');
          schedule(e.type === 'peer-unavailable' ? 4000 : 2500);
        });
        return;
      }
      if (!peer.open) return; // 'open' rappellera connect()
      if (conn) { try { conn.close(); } catch (_) {} }
      const c = peer.connect(PEER_PREFIX + room, { reliable: true, serialization: 'json' });
      conn = c;
      clearTimeout(openTimer);
      openTimer = setTimeout(() => { if (!c.open && conn === c) { onStatus('offline'); schedule(500); } }, 9000);
      c.on('open', () => { clearTimeout(openTimer); onStatus('online'); c.send({ t: 'hello', token }); });
      c.on('data', msg => {
        if (!msg || conn !== c) return;
        if (msg.t === 'state') onState(msg.state);
        if (msg.t === 'res' && waiting.has(msg.id)) {
          const w = waiting.get(msg.id); waiting.delete(msg.id);
          if (msg.error) w.reject(new Error(msg.error)); else w.resolve(msg.ok);
        }
      });
      const lost = () => { if (conn === c) { onStatus('offline'); schedule(2000); } };
      c.on('close', lost);
      c.on('error', lost);
    }
    connect();

    return {
      mode: 'guest', room,
      request(route, body) {
        return new Promise((resolve, reject) => {
          if (!conn || !conn.open) return reject(new Error('Pas encore connecté à la partie.'));
          const id = ++seq;
          waiting.set(id, { resolve, reject });
          conn.send({ t: 'req', id, route, body });
          setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); reject(new Error('Pas de réponse de l\'hôte.')); } }, 8000);
        });
      },
      subscribe(t) { token = t; if (conn && conn.open) conn.send({ t: 'hello', token }); },
      wake() { if (!conn || !conn.open) connect(); },
      close() { closed = true; clearTimeout(retry); if (peer) peer.destroy(); },
      set onState(f) { onState = f; }, set onStatus(f) { onStatus = f; },
    };
  }

  window.Flip7Net = { serverNet, hostNet, guestNet };
})();
