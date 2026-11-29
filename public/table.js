// La "table" : joueurs, jetons de reconnexion, chat et partie.
// Même code pour le serveur PC (Node.js) et pour l'appareil hôte en mode sans PC (navigateur).
(function () {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const { Game } = isNode ? require('./game.js') : window.Flip7Game;

  function randHex(bytes) {
    const a = new Uint8Array(bytes);
    if (isNode) a.set(require('crypto').randomBytes(bytes));
    else crypto.getRandomValues(a);
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  }

  class Table {
    constructor(saved) {
      this.game = new Game(saved && saved.game);
      this.tokens = (saved && saved.tokens) || {}; // jeton secret -> id joueur
      this.chat = (saved && saved.chat) || [];
      this.chatSeq = this.chat.length ? this.chat[this.chat.length - 1].id : 0;
      this.lastChat = {};
      this.conns = new Map(); // id de connexion -> id joueur (ou null)
      this.onChange = () => {};
      if (this.game.phase === 'gameOver') this.game.resetToLobby();
    }

    toJSON() { return { game: this.game, tokens: this.tokens, chat: this.chat }; }

    playerFromToken(t) { return t && this.tokens[t] && this.game.p(this.tokens[t]) ? this.tokens[t] : null; }
    connectedIds() {
      const s = new Set();
      for (const pid of this.conns.values()) if (pid) s.add(pid);
      return s;
    }
    attach(connId, token) { this.conns.set(connId, this.playerFromToken(token)); this.onChange(); }
    detach(connId) { this.conns.delete(connId); this.onChange(); }

    snapshot() {
      const st = this.game.publicState();
      const on = this.connectedIds();
      for (const p of st.players) p.connected = on.has(p.id);
      st.chat = this.chat;
      return st;
    }

    newToken(playerId, connId) {
      const token = randHex(16);
      this.tokens[token] = playerId;
      if (connId) this.conns.set(connId, playerId);
      return token;
    }

    // Traite une demande d'un appareil. Lève une erreur (message en français) si elle est refusée.
    request(route, body, connId) {
      body = body || {};
      const game = this.game;
      const me = this.playerFromToken(body.token);
      const res = this.handle(route, body, me, game, connId);
      this.onChange();
      return res;
    }

    handle(route, body, me, game, connId) {
      switch (route) {
        case 'join': {
          if (me) { if (connId) this.conns.set(connId, me); return { token: body.token, playerId: me }; }
          const name = String(body.name || '').trim().slice(0, 16);
          if (!name) throw new Error('Choisis un prénom.');
          const existing = game.players.find(x => x.name.toLowerCase() === name.toLowerCase());
          if (existing) {
            // reprendre la place d'un joueur déconnecté (téléphone changé, cache vidé…)
            if (this.connectedIds().has(existing.id)) throw new Error('Ce prénom est déjà utilisé à la table.');
            for (const [t, id] of Object.entries(this.tokens)) if (id === existing.id) delete this.tokens[t];
            return { token: this.newToken(existing.id, connId), playerId: existing.id };
          }
          const id = randHex(6);
          game.addPlayer(id, name);
          return { token: this.newToken(id, connId), playerId: id };
        }
        case 'leave': {
          if (!me) throw new Error('Joueur inconnu.');
          game.removePlayer(me);
          delete this.tokens[body.token];
          if (connId) this.conns.set(connId, null);
          return { ok: true };
        }
        case 'kick': {
          if (!me) throw new Error('Joueur inconnu.');
          if (this.connectedIds().has(body.playerId)) throw new Error('Ce joueur est connecté.');
          game.removePlayer(body.playerId);
          return { ok: true };
        }
        case 'start': {
          if (!me) throw new Error('Rejoins d\'abord la table.');
          game.start();
          return { ok: true };
        }
        case 'next': {
          if (!me) throw new Error('Joueur inconnu.');
          if (game.phase === 'gameOver') game.start(); else game.nextRound();
          return { ok: true };
        }
        case 'chat': {
          if (!me) throw new Error('Rejoins d\'abord la table.');
          const text = String(body.text || '').replace(/\s+/g, ' ').trim();
          if (!text) throw new Error('Message vide.');
          if ([...text].length > 120) throw new Error('Message trop long (120 caractères maximum).');
          const now = Date.now();
          if (this.lastChat[me] && now - this.lastChat[me] < 700) throw new Error('Doucement !');
          this.lastChat[me] = now;
          this.chat.push({ id: ++this.chatSeq, from: me, name: game.name(me), text, at: now });
          if (this.chat.length > 60) this.chat = this.chat.slice(-60);
          return { ok: true };
        }
        case 'lobby': {
          if (!me) throw new Error('Joueur inconnu.');
          game.resetToLobby();
          return { ok: true };
        }
        case 'action': {
          if (!me) throw new Error('Joueur inconnu.');
          const pend = game.pending;
          if (!pend) throw new Error('Aucune action attendue.');
          // on peut jouer à la place d'un joueur déconnecté pour ne pas bloquer la table
          if (pend.player !== me && this.connectedIds().has(pend.player)) throw new Error('Ce n\'est pas ton tour.');
          game.act(pend.player, body.action || {});
          return { ok: true };
        }
        default:
          throw new Error('Demande inconnue.');
      }
    }
  }

  if (isNode) module.exports = { Table };
  else window.Flip7Table = { Table };
})();
