# Flip 7 — table locale

Le jeu de cartes **Flip 7** jouable à plusieurs, chacun sur son appareil (PC, iPhone, iPad). Gratuit et sans compte.

Deux façons de jouer :

- **Avec le PC** (sections 1 à 3) : le PC Windows fait tourner un petit serveur, les iPhone et iPad le rejoignent sur le Wi-Fi de la maison. Pas besoin d'Internet pendant la partie.
- **Sans PC** (section 0) : uniquement des iPhone et des iPad. Un appareil crée la partie, les autres la rejoignent avec un code. Il faut une connexion Internet.

---

## 0. Jouer sans PC (iPhone et iPad seuls)

1. Sur l'appareil qui organise, ouvre **https://chamiroquai.github.io/flip7-local/** dans Safari et touche **Créer une partie**. Un code de 5 lettres et un QR code s'affichent.
2. Sur chaque autre appareil : scanne le QR code avec l'**Appareil photo**, ou ouvre la même adresse et entre le code dans **Rejoindre une partie**.
3. Chacun entre son prénom, puis quelqu'un touche **Lancer la partie**. Le chat fonctionne comme avec le PC.

À savoir :

- L'appareil qui a créé la partie (l'« hôte ») fait office de serveur : il doit **garder le jeu ouvert à l'écran**. S'il se verrouille ou change d'application, la partie se met en pause pour tout le monde, puis reprend quand il rouvre le jeu (la partie est sauvegardée sur cet appareil). Le jeu demande à l'écran de rester allumé quand c'est possible ; sinon, règle *Réglages → Luminosité et affichage → Verrouillage automatique* sur *Jamais* le temps de la partie.
- Il faut Internet (Wi-Fi ou 4G/5G) pour que les appareils se trouvent. Ensuite ils échangent en direct ; le même Wi-Fi est le plus fiable.
- La mise en relation passe par le service gratuit de PeerJS (0.peerjs.com). S'il est indisponible, utilise le mode PC.
- Pour ajouter le jeu sur l'écran d'accueil : Safari → bouton Partager → **Sur l'écran d'accueil**. En rouvrant le jeu, le bouton « Reprendre ma partie » permet à l'hôte de retrouver la partie en cours.

---

## 1. Installation (une seule fois, sur le PC Windows)

1. **Installer Node.js** (le moteur qui fait tourner le serveur, gratuit) :
   va sur <https://nodejs.org/fr/download>, télécharge l'installeur Windows **LTS** (fichier `.msi`), lance-le et clique sur *Suivant* jusqu'à la fin. Les options par défaut conviennent.
2. **Télécharger le jeu** : sur la page GitHub du projet, clique sur le bouton vert **Code**, puis **Download ZIP**.
3. Dans le dossier *Téléchargements*, fais un clic droit sur `flip7-local-main.zip` → **Extraire tout…** → choisis par exemple `Documents`. Tu obtiens un dossier `flip7-local-main`.

## 2. Lancer une partie

1. Dans le dossier `flip7-local-main`, **double-clique sur `lancer.bat`**.
   - Si Windows affiche « Windows a protégé votre ordinateur » : clique sur **Informations complémentaires**, puis **Exécuter quand même**.
   - La toute première fois, le pare-feu Windows demande l'autorisation pour Node.js : coche **Réseaux privés** puis clique sur **Autoriser**. C'est ce qui permet aux iPhone et iPad de se connecter.
2. Une fenêtre noire s'ouvre (le serveur : **laisse-la ouverte** pendant la partie) et le navigateur du PC affiche le jeu, avec un **QR code**.
3. Sur le PC : entre ton prénom et rejoins la table (ou n'utilise le PC que comme serveur, au choix).
4. Sur chaque **iPhone / iPad**, connecté au **même Wi-Fi** que le PC : ouvre l'**Appareil photo**, vise le QR code, touche le lien qui apparaît. Ou tape l'adresse affichée sous le QR code dans Safari (par exemple `http://192.168.1.20:7777`).
5. Chacun entre son prénom. Quand tout le monde est là, n'importe qui touche **Lancer la partie**.

Pour arrêter : ferme la fenêtre noire. La partie en cours est sauvegardée et reprend au prochain lancement.

**Chat :** le bouton 💬 en bas à droite ouvre le chat de la table (messages courts de 120 caractères maximum, avec des smileys). Une pastille rouge indique les messages non lus.

**Astuce iPhone / iPad :** dans Safari, touche le bouton Partager → **Sur l'écran d'accueil**. Le jeu s'ouvre ensuite comme une application, en plein écran (le serveur du PC doit quand même être lancé).

---

## 3. Si ça ne marche pas

| Problème | Solution |
|---|---|
| L'iPhone n'arrive pas à ouvrir la page | Vérifie qu'il est sur le **même Wi-Fi** que le PC (pas en 4G/5G, pas sur un réseau « invité »). |
| Toujours rien | Le réseau du PC doit être en profil **Privé** : *Paramètres* → *Réseau et Internet* → *Wi-Fi* (ou *Ethernet*) → ton réseau → *Type de profil réseau* → **Privé**. |
| J'ai refusé le pare-feu la première fois | Tape « Autoriser une application via le Pare-feu Windows » dans la recherche Windows → *Modifier les paramètres* → coche **Privé** sur la ligne *Node.js* (ou *Node.js JavaScript Runtime*). |
| « Node.js n'est pas installé » | Refais l'étape 1 de l'installation, puis relance `lancer.bat`. |
| « Le port 7777 est déjà utilisé » | Le jeu tourne déjà dans une autre fenêtre noire : utilise celle-là, ou ferme-la avant de relancer. |
| L'adresse a changé depuis la dernière fois | C'est normal, la box attribue parfois une nouvelle adresse au PC : rescanne le QR code affiché sur le PC. |
| Un iPhone s'est mis en veille | Il se reconnecte tout seul en rallumant l'écran. Sinon, recharge la page : il retrouve sa place. |
| Un joueur a changé d'appareil ou a quitté | Sur le nouvel appareil, entre **le même prénom** (ou touche son nom dans « Reprendre la place de ») : il retrouve ses cartes et son score. Pendant qu'il est déconnecté, les autres peuvent jouer son tour à sa place pour ne pas bloquer la table. |
| Le PC se met en veille | Le serveur s'arrête avec lui : désactive la mise en veille pendant la partie, ou bouge la souris de temps en temps. |

**Mettre à jour le jeu :** retélécharge le ZIP depuis GitHub et remplace le dossier.

---

## 4. Règles appliquées

Le jeu suit le livret de règles français : objectif 200 points, Stop ou Encore, saut en cas de doublon, Flip 7 (+15), bonus +2 à +10 et ×2, cartes Stop, Trois à la suite et Seconde Chance, pioche reformée à partir de la défausse quand elle est vide, manche supplémentaire en cas d'égalité en tête.

Points où l'application a dû trancher (le livret n'est pas explicite) :

- **Pas de distribution initiale** : comme dans le livret, chaque joueur choisit dès le premier tour entre Stop et Encore.
- **Seconde Chance révélée pendant un « Trois à la suite »** : elle est gardée immédiatement et peut donc sauver le joueur pendant ces 3 cartes. Les cartes Stop et Trois à la suite révélées pendant l'effet sont, elles, appliquées après, comme l'indique le livret.
- **2 joueurs** sont acceptés, même si la boîte recommande 3 joueurs ou plus.
- Tout est visible par tous (comme autour d'une vraie table), sauf l'ordre de la pioche.

---

## Pour les curieux

- `server.js` : le serveur du mode PC (Node.js seul, aucune bibliothèque à installer).
- `public/game.js` : toutes les règles du jeu ; `public/table.js` : joueurs, chat, reconnexions. Ces deux fichiers servent aux deux modes.
- `public/net.js` : la communication (serveur PC, ou direct entre appareils via WebRTC pour le mode sans PC).
- `public/` : l'interface, publiée aussi sur GitHub Pages pour le mode sans PC.
- `npm test` : vérifie des scénarios de règles précis et simule 3 000 parties automatiques.

Flip 7 est un jeu d'Eric Olsen. Cette application est un projet personnel non officiel, pour jouer en famille avec un exemplaire du jeu ; les visuels sont originaux. QR codes générés avec [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) et connexion directe avec [PeerJS](https://github.com/peers/peerjs) (licences MIT).
