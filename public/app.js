'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let NET = null;
  let chatSeen = 0;          // couche réseau (mode PC, hôte ou invité)
  let KEY = 'flip7-';      // préfixe des données mémorisées sur l'appareil
  let token = '', myId = '';
  let S = null;            // dernier état reçu
  let seenCards = new Set();
  let lastFlash = null;
  let info = null;
  const params = new URLSearchParams(location.search);
  const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

  // ---------- réseau ----------
  async function post(path, data) {
    try { return await NET.request(path, Object.assign({ token }, data || {})); }
    catch (e) { toast(e.message || 'Erreur'); throw e; }
  }
  function connect() { NET.subscribe(token); }
  document.addEventListener('visibilitychange', () => {
    // iOS coupe les connexions quand l'écran se verrouille : on les relance au retour
    if (!document.hidden && NET) { NET.wake(); keepAwake(); }
  });

  // Empêche l'écran de se mettre en veille pendant la partie (si l'appareil le permet)
  let wakeLock = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (_) {}
  }
  document.addEventListener('click', keepAwake);

  function useNet(net, keyPrefix) {
    NET = net; KEY = keyPrefix;
    token = localStorage.getItem(KEY + 'token') || '';
    myId = localStorage.getItem(KEY + 'id') || '';
    chatSeen = Number(localStorage.getItem(KEY + 'chat-seen') || 0);
    NET.onState = st => { S = st; render(); };
    NET.onStatus = s => {
      const off = $('offline');
      if (s === 'online') { off.hidden = true; return; }
      off.hidden = false;
      off.textContent = s === 'notfound' ? 'Partie ' + NET.room + ' introuvable pour l\'instant. Vérifie le code ; l\'appareil qui a créé la partie doit garder le jeu ouvert à l\'écran. Nouvel essai en cours…'
        : s === 'offline' ? (NET.mode === 'server' ? 'Connexion au serveur perdue… reconnexion en cours.' : NET.mode === 'guest' ? 'Connexion à l\'hôte perdue… reconnexion en cours. L\'appareil qui a créé la partie doit garder le jeu ouvert à l\'écran.' : 'Connexion à Internet perdue… nouvel essai en cours.')
          : s;
    };
    $('home').hidden = true;
    $('menuBtn').hidden = false;
    if (NET.mode !== 'server') $('inviteHelp').textContent = 'Chaque joueur ouvre le jeu sur son appareil, puis scanne ce QR code avec l\'appareil photo ou entre le code dans « Rejoindre une partie ».';
    document.body.classList.toggle('p2p', NET.mode !== 'server');
    if (NET.room) $('offline').hidden = false, $('offline').textContent = 'Connexion à la partie ' + NET.room + '…';
    connect();
  }

  // Choix du mode au démarrage
  async function boot() {
    const room = (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!room && location.protocol === 'http:' && !location.hostname.endsWith('github.io')) {
      try {
        const ctl = new AbortController(); setTimeout(() => ctl.abort(), 2500);
        const r = await fetch('api/info', { signal: ctl.signal });
        if (r.ok) { info = await r.json(); useNet(Flip7Net.serverNet(), 'flip7-'); return; }
      } catch (_) {}
    }
    if (room) return startP2P(room, localStorage.getItem('flip7-hosting') === room);
    showHome();
  }

  function loadPeerJS() {
    return new Promise((resolve, reject) => {
      if (window.Peer) return resolve();
      const s = document.createElement('script');
      s.src = 'vendor/peerjs.min.js'; s.onload = resolve; s.onerror = () => reject(new Error('Chargement impossible'));
      document.head.appendChild(s);
    });
  }
  async function startP2P(room, asHost) {
    await loadPeerJS();
    const url = new URL(location.href); url.searchParams.set('room', room);
    history.replaceState(null, '', url);
    localStorage.setItem('flip7-last-room', room);
    useNet(asHost ? Flip7Net.hostNet(room) : Flip7Net.guestNet(room), 'flip7-p2p-' + room + '-');
  }
  function inviteURL(room) {
    const u = new URL(location.href); u.search = ''; u.hash = '';
    u.searchParams.set('room', room);
    if (params.get('peer')) u.searchParams.set('peer', params.get('peer'));
    return u.toString();
  }

  function showHome() {
    for (const k of ['join', 'lobby', 'table']) $(k).hidden = true;
    $('home').hidden = false;
    $('menuBtn').hidden = true;
    $('info').textContent = 'Sans PC';
    const hosting = localStorage.getItem('flip7-hosting');
    const last = localStorage.getItem('flip7-last-room');
    let resume = '';
    if (hosting) resume += '<button class="wide" data-resume-host="' + esc(hosting) + '">Reprendre ma partie ' + esc(hosting) + ' (j\'en suis l\'hôte)</button>';
    if (last && last !== hosting) resume += '<button class="wide" data-resume-guest="' + esc(last) + '">Revenir dans la partie ' + esc(last) + '</button>';
    $('homeResume').innerHTML = resume;
  }
  $('createBtn').onclick = () => {
    let room = '';
    for (let i = 0; i < 5; i++) room += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    localStorage.setItem('flip7-hosting', room);
    startP2P(room, true).catch(e => toast(e.message));
  };
  $('joinCodeForm').addEventListener('submit', e => {
    e.preventDefault();
    const room = $('codeInput').value.toUpperCase().replace(/[^A-Z]/g, '');
    if (room.length < 4) { toast('Le code fait 5 lettres.'); return; }
    startP2P(room, localStorage.getItem('flip7-hosting') === room).catch(err => toast(err.message));
  });
  $('homeResume').onclick = e => {
    const d = e.target.dataset;
    if (d.resumeHost) startP2P(d.resumeHost, true).catch(err => toast(err.message));
    if (d.resumeGuest) startP2P(d.resumeGuest, false).catch(err => toast(err.message));
  };

  // ---------- rendu des cartes ----------
  function cardHTML(c, extra) {
    const cls = ['card'];
    if (!seenCards.has(c.id)) cls.push('new');
    if (extra) cls.push(extra);
    if (c.kind === 'number') {
      const h = (c.value * 29 + 200) % 360;
      return '<div class="' + cls.join(' ') + '" style="--c:linear-gradient(160deg,hsl(' + h + ' 90% 82%),hsl(' + h + ' 70% 62%))">' + c.value + '</div>';
    }
    cls.push('k-' + c.kind);
    if (c.kind === 'plus') return '<div class="' + cls.join(' ') + '">+' + c.value + '<small>bonus</small></div>';
    if (c.kind === 'x2') return '<div class="' + cls.join(' ') + '">×2<small>bonus</small></div>';
    cls.push('special');
    if (c.kind === 'stop') return '<div class="' + cls.join(' ') + '">✋<small>Stop</small></div>';
    if (c.kind === 'three') return '<div class="' + cls.join(' ') + '">3<small>à la suite</small></div>';
    if (c.kind === 'second') return '<div class="' + cls.join(' ') + '">♥<small>Seconde chance</small></div>';
    return '';
  }
  const CARD_NAME = { stop: 'Stop', three: 'Trois à la suite', second: 'Seconde Chance' };
  const STATUS = { active: 'en jeu', stopped: 'stoppé', busted: 'a sauté', out: '' };
  const pname = id => { const p = S.players.find(x => x.id === id); return p ? p.name : '?'; };

  // ---------- rendu général ----------
  function render() {
    const me = S.players.find(p => p.id === myId);
    if (!me) { myId = ''; }
    const screens = { join: !me, lobby: me && S.phase === 'lobby', table: me && S.phase !== 'lobby' };
    for (const k in screens) $(k).hidden = !screens[k];
    $('info').innerHTML = S.phase === 'lobby' ? (NET.room ? 'Partie ' + esc(NET.room) : 'Salon') : 'Manche ' + S.round + ' · objectif ' + S.winScore + '<br>pioche : ' + S.deckCount + ' cartes';
    if (!me) {
      $('actionBar').hidden = true; hideModal(); renderChat(null);
      const free = S.players.filter(p => !p.connected);
      $('resume').innerHTML = S.phase !== 'lobby' && free.length
        ? '<p class="muted">Une partie est en cours. Reprendre la place de :</p><div class="choices">' + free.map(p => '<button data-resume="' + esc(p.name) + '">' + esc(p.name) + '</button>').join('') + '</div>'
        : '';
      return;
    }
    if (S.phase === 'lobby') renderLobby();
    else renderTable(me);
    for (const p of S.players) for (const c of p.cards) seenCards.add(c.id);
    renderChat(me);
  }

  function renderLobby() {
    $('actionBar').hidden = true; hideModal();
    $('lobbyPlayers').innerHTML = S.players.map((p, i) =>
      '<li><span class="dot' + (p.connected ? '' : ' off') + '"></span><span class="grow">' + esc(p.name) + (p.id === myId ? ' <span class="muted">(toi)</span>' : '') + '</span>' +
      (!p.connected && p.id !== myId ? '<button class="small ghost" data-kick="' + p.id + '">Retirer</button>' : '') + '</li>').join('');
    const n = S.players.length;
    $('startBtn').disabled = n < 2;
    $('startHint').textContent = n < 2 ? 'Il faut au moins 2 joueurs (3 ou plus recommandés).' : n + ' joueurs. N\'importe qui peut lancer la partie quand tout le monde est là.';
    renderInvite($('addresses'));
  }

  function qrImg(text) {
    try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return '<div class="qr"><img alt="QR code" src="' + q.createDataURL(6, 0) + '"></div>'; } catch (_) { return ''; }
  }
  function renderInvite(el) {
    if (NET.mode !== 'server') {
      el.innerHTML = '<div class="addr"><div class="code">' + esc(NET.room) + '</div>' + qrImg(inviteURL(NET.room)) +
        '<p class="muted small">Scanne ce code avec l\'appareil photo, ou ouvre le jeu et touche « Rejoindre » avec le code ' + esc(NET.room) + '.</p></div>';
      return;
    }
    if (!info) { fetch('api/info').then(r => r.json()).then(j => { info = j; renderInvite(el); }); return; }
    if (!info.addresses.length) { el.innerHTML = '<p class="error">Aucune adresse réseau trouvée : le PC est-il connecté au Wi-Fi ou à la box ?</p>'; return; }
    el.innerHTML = info.addresses.map(ip => {
      const url = 'http://' + ip + ':' + info.port;
      return '<div class="addr">' + qrImg(url) + '<code>' + url + '</code></div>';
    }).join('');
  }

  function renderTable(me) {
    const pend = S.pending;
    const turnId = pend ? pend.player : null;
    // bandeau
    let b = '', mine = false;
    if (S.phase === 'playing' && pend) {
      mine = pend.player === myId;
      if (pend.kind === 'turn') b = mine ? '<b>À toi !</b> Stop ou encore ?' : 'Au tour de <b>' + esc(pname(pend.player)) + '</b>…';
      else b = mine ? '<b>À toi</b> de choisir qui reçoit la carte ' + CARD_NAME[pend.card.kind] + '.' : '<b>' + esc(pname(pend.player)) + '</b> choisit une cible pour ' + CARD_NAME[pend.card.kind] + '…';
    } else if (S.phase === 'roundEnd') b = 'Fin de la manche ' + S.round + '.';
    else if (S.phase === 'gameOver') b = '<b>' + esc(pname(S.winner)) + '</b> gagne la partie !';
    $('banner').innerHTML = b;
    $('banner').className = mine ? 'me' : '';

    // joueurs : moi en premier, puis l'ordre de jeu
    const order = S.players.slice();
    const mi = order.findIndex(p => p.id === myId);
    const sorted = order.slice(mi).concat(order.slice(0, mi));
    $('players').innerHTML = sorted.map(p => {
      const nums = {};
      const cls = ['player', p.status];
      if (p.id === myId) cls.push('me');
      if (p.id === turnId && S.phase === 'playing') cls.push('turn');
      const chips = [];
      if (p.id === S.dealer) chips.push('<span class="chip dealer">Donneur</span>');
      if (S.phase === 'playing' && STATUS[p.status]) chips.push('<span class="chip ' + p.status + '">' + STATUS[p.status] + '</span>');
      if (p.flip7) chips.push('<span class="chip flip7">FLIP 7</span>');
      if (!p.connected) chips.push('<span class="chip">déconnecté</span>');
      const cards = p.cards.map(c => {
        let extra = '';
        if (c.kind === 'number') { if (nums[c.value]) extra = 'dup'; nums[c.value] = 1; }
        return cardHTML(c, extra);
      }).join('') || '<span class="empty">aucune carte</span>';
      const pct = Math.min(100, p.total / S.winScore * 100);
      const nb = p.cards.filter(c => c.kind === 'number').length;
      return '<div class="' + cls.join(' ') + '"><div class="phead"><span class="pname">' + esc(p.name) + (p.id === myId ? ' <small>(toi)</small>' : '') + '</span>' + chips.join('') +
        '<span class="pscore">manche <b>' + (p.status === 'busted' ? 0 : p.value) + '</b> · total <b>' + p.total + '</b>' + (S.phase === 'playing' ? '<br>' + nb + '/7 numéros' : '') + '</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="cards' + (p.id === myId ? ' big-cards' : '') + '">' + cards + '</div></div>';
    }).join('');

    // cartes sorties
    let seenHTML = '';
    for (let v = 0; v <= 12; v++) seenHTML += '<div><b>' + v + '</b>' + S.seen[v] + '/' + Math.max(1, v) + '</div>';
    $('seen').innerHTML = seenHTML;

    // journal
    $('log').innerHTML = S.log.slice().reverse().map(l => '<li>' + esc(l.text) + '</li>').join('');

    // annonce visuelle (saut, flip 7…)
    if (lastFlash === null) lastFlash = JSON.stringify(S.flash); // pas d'annonce périmée à l'ouverture
    if (S.flash && JSON.stringify(S.flash) !== lastFlash) {
      lastFlash = JSON.stringify(S.flash);
      const who = S.flash.player === myId ? 'Tu' : pname(S.flash.player);
      if (S.flash.type === 'bust') toast(S.flash.player === myId ? 'Tu sautes !' : who + ' saute !');
      if (S.flash.type === 'saved') toast((S.flash.player === myId ? 'Ta' : 'La') + ' Seconde Chance ' + (S.flash.player === myId ? 'te' : 'sauve ' + who) + (S.flash.player === myId ? ' sauve !' : ' !'), 'good');
      if (S.flash.type === 'flip7') toast('FLIP 7 ! ' + pname(S.flash.player), 'gold');
    }

    renderActions(me, pend);
    renderModal(pend);
  }

  function renderActions(me, pend) {
    const bar = $('actionBar');
    if (S.phase !== 'playing' || !pend || pend.kind !== 'turn') { bar.hidden = true; return; }
    const target = S.players.find(p => p.id === pend.player);
    const forOther = pend.player !== myId;
    if (forOther && target.connected) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.innerHTML = (forOther ? '<div class="hint">' + esc(target.name) + ' est déconnecté : tu peux jouer à sa place.</div>' : '') +
      '<button class="btn-stop" data-act="stop">STOP</button><button class="btn-hit" data-act="hit">ENCORE</button>';
  }

  // fenêtres : choix de cible, fin de manche, fin de partie
  let modalKey = '';
  function renderModal(pend) {
    let key = '', html = '';
    if (S.phase === 'playing' && pend && pend.kind === 'target') {
      const chooser = S.players.find(p => p.id === pend.player);
      const can = pend.player === myId || !chooser.connected;
      if (can) {
        key = 'target' + S.version;
        const k = pend.card.kind;
        const help = k === 'stop' ? 'Le joueur ciblé sort immédiatement de la manche et garde ses points.' :
          k === 'three' ? 'Le joueur ciblé reçoit les 3 prochaines cartes de la pioche.' :
            'Tu as déjà une Seconde Chance : donne celle-ci à un autre joueur encore en jeu.';
        html = '<h2>' + (pend.player === myId ? '' : esc(chooser.name) + ' (déconnecté) : ') + 'carte ' + CARD_NAME[k] + '</h2>' +
          '<div class="center">' + cardHTML(pend.card) + '</div><p class="muted center">' + help + '</p><div class="choices">' +
          pend.choices.map(id => '<button data-target="' + id + '">' + esc(pname(id)) + (id === pend.player ? ' (soi-même)' : '') + '</button>').join('') + '</div>';
      }
    } else if (S.phase === 'roundEnd' || S.phase === 'gameOver') {
      key = S.phase + S.round;
      const lr = S.lastRound;
      const rows = lr.summary.slice().sort((a, b) => b.total - a.total).map(s =>
        '<tr><td>' + esc(s.name) + (s.flip7 ? ' <span class="chip flip7">FLIP 7</span>' : '') + (s.status === 'busted' ? ' <span class="chip busted">a sauté</span>' : '') + '</td><td class="n">+' + s.score + '</td><td class="n"><b>' + s.total + '</b></td></tr>').join('');
      html = (S.phase === 'gameOver' ? '<div class="winner">🏆 ' + esc(pname(S.winner)) + ' gagne !</div>' : '<h2>Fin de la manche ' + lr.round + '</h2>') +
        '<table class="sum"><tr><th>Joueur</th><th class="n">Manche</th><th class="n">Total</th></tr>' + rows + '</table>' +
        (S.phase === 'gameOver'
          ? '<button class="primary big" data-next>Rejouer avec les mêmes joueurs</button><button class="wide" data-lobby>Retour au salon</button>'
          : '<button class="primary big" data-next>Manche suivante</button><p class="muted small center">N\'importe quel joueur peut lancer la manche suivante.</p>');
    }
    if (!html) { if (modalKey !== 'info') hideModal(); return; }
    if (key !== modalKey) { $('modalBody').innerHTML = html; modalKey = key; }
    $('modal').hidden = false;
  }
  function hideModal() { $('modal').hidden = true; modalKey = ''; }

  let toastTimer;
  function toast(msg, kind) {
    const t = $('toast'); t.textContent = msg; t.className = kind || ''; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- interactions ----------
  let busy = false;
  async function once(fn) { if (busy) return; busy = true; try { await fn(); } catch (_) {} finally { busy = false; } }

  $('joinForm').addEventListener('submit', e => {
    e.preventDefault();
    once(async () => {
      $('joinError').textContent = '';
      try {
        const j = await post('join', { name: $('nameInput').value });
        token = j.token; myId = j.playerId;
        localStorage.setItem(KEY + 'token', token); localStorage.setItem(KEY + 'id', myId);
        connect();
      } catch (err) { $('joinError').textContent = err.message; }
    });
  });
  $('resume').onclick = e => { const n = e.target.dataset.resume; if (n) { $('nameInput').value = n; $('joinForm').requestSubmit(); } };
  $('startBtn').onclick = () => once(() => post('start'));
  $('leaveBtn').onclick = () => once(async () => { await post('leave'); forget(); });
  $('lobbyPlayers').onclick = e => { const id = e.target.dataset.kick; if (id) once(() => post('kick', { playerId: id })); };
  $('actionBar').onclick = e => { const a = e.target.dataset.act; if (a) once(() => post('action', { action: { type: a } })); };
  $('modalBody').onclick = e => {
    const d = e.target.dataset;
    if (d.target) once(() => post('action', { action: { type: 'target', target: d.target } }));
    if ('next' in d) once(() => post('next'));
    if ('lobby' in d) once(() => post('lobby'));
    if ('closeinfo' in d) hideModal();
  };

  function forget() {
    token = ''; myId = '';
    localStorage.removeItem(KEY + 'token'); localStorage.removeItem(KEY + 'id');
    connect();
  }

  // menu
  $('menuBtn').onclick = () => { $('menu').hidden = false; };
  $('mClose').onclick = () => { $('menu').hidden = true; };
  $('menu').onclick = e => { if (e.target.id === 'menu') $('menu').hidden = true; };
  $('mQuit').onclick = () => {
    $('menu').hidden = true;
    const host = NET.mode === 'host';
    if (!confirm(host ? 'Fermer cette partie ? Elle s\'arrêtera pour tous les joueurs.' : 'Quitter cette partie ? Tu pourras la rejoindre à nouveau avec son code.')) return;
    if (host) localStorage.removeItem('flip7-hosting');
    NET.close();
    location.href = location.pathname + (params.get('peer') ? '?peer=' + encodeURIComponent(params.get('peer')) : '');
  };
  $('mSwitch').onclick = () => { $('menu').hidden = true; forget(); };
  $('mLobby').onclick = () => {
    $('menu').hidden = true;
    if (confirm('Abandonner la partie en cours pour tout le monde et revenir au salon ?')) once(() => post('lobby'));
  };
  $('mInvite').onclick = () => {
    $('menu').hidden = true;
    $('modalBody').innerHTML = '<h2>Inviter un appareil</h2><p class="muted">Même Wi-Fi que ce PC, puis scanner le code ou taper l\'adresse dans Safari. Pendant une partie, un nouveau joueur ne peut pas s\'asseoir, mais un joueur existant peut reprendre sa place avec le même prénom.</p><div id="inv2"></div><button class="primary big" data-closeinfo>Fermer</button>';
    modalKey = 'info'; $('modal').hidden = false; renderInvite($('inv2'));
  };
  $('mRules').onclick = () => {
    $('menu').hidden = true;
    $('modalBody').innerHTML = '<h2>Rappel des règles</h2><div class="rules">' +
      '<p>À ton tour : <b>STOP</b> (tu sors de la manche et gardes tes points) ou <b>ENCORE</b> (tu reçois une carte).</p>' +
      '<p>Un Numéro que tu as déjà : tu <b>sautes</b> et ne marques rien cette manche.</p>' +
      '<p><b>7 Numéros différents</b> : Flip 7 ! La manche s\'arrête pour tous et tu gagnes 15 points de plus.</p>' +
      '<p><b>Bonus</b> : +2 à +10 s\'ajoutent, ×2 double tes Numéros (pas les bonus ni les 15 points du Flip 7).</p>' +
      '<p><b>Stop</b> : le joueur ciblé sort de la manche avec ses points.</p>' +
      '<p><b>Trois à la suite</b> : le joueur ciblé reçoit 3 cartes d\'affilée. Les cartes Stop ou Trois à la suite qu\'il révèle pendant ce temps sont appliquées après.</p>' +
      '<p><b>Seconde Chance</b> : annule un doublon (les deux cartes sont défaussées). Une seule par joueur ; la deuxième est donnée à un autre joueur.</p>' +
      '<p>La partie s\'arrête à la fin d\'une manche où quelqu\'un a 200 points ou plus. En cas d\'égalité en tête, on joue une manche de plus.</p>' +
      '</div><button class="primary big" data-closeinfo>Fermer</button>';
    modalKey = 'info'; $('modal').hidden = false;
  };

  // ---------- chat ----------
  const EMOJIS = ['😀', '😂', '😅', '😎', '😏', '🤔', '😱', '😭', '😡', '🙈', '🤞', '🍀', '👏', '👍', '🔥', '💥', '🎉', '❤️'];

  let chatLast = -1;
  let peekTimer;
  const onlyEmoji = t => /^(\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(t) && !/^[\d#*\s]+$/.test(t);
  $('emojis').innerHTML = EMOJIS.map(e => '<button type="button" data-e="' + e + '">' + e + '</button>').join('');

  function renderChat(me) {
    const list = (S && S.chat) || [];
    $('chatBtn').hidden = !me;
    if (!me) { $('chat').hidden = true; $('chatPeek').hidden = true; return; }
    const low = $('actionBar').hidden;
    $('chatBtn').classList.toggle('low', low);
    $('chatPeek').classList.toggle('low', low);
    const lastId = list.length ? list[list.length - 1].id : 0;
    if (lastId < chatSeen) chatSeen = 0; // le serveur a été réinitialisé
    const open = !$('chat').hidden;
    if (lastId !== chatLast) {
      const firstRender = chatLast === -1;
      chatLast = lastId;
      $('chatList').innerHTML = list.length ? list.map(m =>
        '<div class="msg' + (m.from === myId ? ' mine' : '') + (onlyEmoji(m.text) && [...m.text].length <= 6 ? ' big' : '') + '"><b>' + esc(m.name) + '</b><span class="t">' + esc(m.text) + '</span></div>').join('')
        : '<p class="none">Aucun message pour l\'instant.<br>Lance la discussion !</p>';
      $('chatList').scrollTop = $('chatList').scrollHeight;
      const last = list[list.length - 1];
      if (!open && !firstRender && last && last.from !== myId && last.id > chatSeen) {
        $('chatPeek').innerHTML = '<b>' + esc(last.name) + '</b>' + esc(last.text);
        $('chatPeek').hidden = false;
        clearTimeout(peekTimer); peekTimer = setTimeout(() => { $('chatPeek').hidden = true; }, 4000);
      }
    }
    if (open) markChatRead(lastId);
    const unread = list.filter(m => m.id > chatSeen && m.from !== myId).length;
    $('chatBadge').hidden = !unread;
    $('chatBadge').textContent = unread > 9 ? '9+' : unread;
  }
  function markChatRead(id) { chatSeen = id; localStorage.setItem(KEY + 'chat-seen', id); }
  function openChat() {
    $('chat').hidden = false; $('chatPeek').hidden = true;
    $('chatList').scrollTop = $('chatList').scrollHeight;
    renderChat(true);
  }
  $('chatBtn').onclick = openChat;
  $('chatPeek').onclick = openChat;
  $('chatClose').onclick = () => { $('chat').hidden = true; $('chatInput').blur(); };
  $('chat').onclick = e => { if (e.target.id === 'chat') $('chat').hidden = true; };
  $('emojis').onclick = e => {
    const em = e.target.dataset.e; if (!em) return;
    const inp = $('chatInput');
    if ([...(inp.value + em)].length > 120) return;
    inp.value += em;
  };
  $('chatForm').addEventListener('submit', e => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    post('chat', { text }).then(() => { $('chatInput').value = ''; }).catch(() => {});
  });

  boot();
})();
