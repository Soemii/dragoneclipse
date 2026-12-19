# Schadens-Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Web-App, die Schaden, Power und Conditions auf zwei Handys synchron hält.

**Architecture:** `js/state.js` enthält reine Funktionen ohne DOM und Netz. `js/sync.js` kapselt PeerJS. `js/app.js` rendert, speichert und verbindet beides.

**Tech Stack:** HTML, CSS, ES-Module, PeerJS, QR-Generator, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-19-schadens-tracker-design.md`

## Global Constraints

- Kein Framework, kein Build-Schritt, Bibliotheken fest versioniert in `vendor/`.
- Nur STUN, kein TURN.
- Grenzen: Schaden >= 0, Power 0-10, Burn 0-5, Slow/Weak/Silence 0-1.
- Höchstens 2 aktive Mystlings pro Gerät, höchstens 2 Geräte.
- Fremddaten validieren, nur über `textContent` anzeigen.
- Oberfläche deutsch, Spielbegriffe englisch. Relative Pfade (Pages-Unterordner).
- Commits: Conventional Commits mit Scope, Arbeit auf `feat/damage-tracker`.

## Review Focus

- Beide senken offline denselben Gegnerschaden: Summe wird nie negativ, nächster Tipp auf + wirkt sofort (Task 1).
- Mitspieler startet Kampf: eigene Power/Conditions auf 0, Schaden bleibt (Task 1).
- Kaputte oder fremde Nachricht: letzter gültiger Stand bleibt (Task 1).
- Veralteter Stand nach Neuverbinden: alter Kampf überschreibt neuen nicht (Task 1).
- Kaputter `localStorage`-Inhalt: App startet trotzdem (Task 3).

### Task 1: Zustandslogik

**Files:** Create `package.json`, `.gitignore`, `js/state.js`; Test `test/state.test.js`

**Produces:**
- `LIMITS`, `STATS`
- `newOwn(playerId) -> Own`, mit `Own = {v, playerId, mystlings, fight: {nr, id, enemy}, contribution}`
- `changeMystling(own, id, key, delta) -> Own`
- `enemyTotals(own, peer) -> Counters`
- `changeEnemy(own, peer, key, delta) -> Own`
- `startFight(own, enemy, fightId) -> Own`, `endScenario(own, fightId) -> Own`
- `adoptPeer(own, peer) -> Own`
- `parseCreature(data) -> Creature | null`, `parseOwn(data) -> Own | null`
- `remaining(creature, damage) -> number`

- [ ] Tests schreiben: Grenzen je Zähler; Summe aus `+3` und `+4` ergibt 7; beidseitiges Offline-Senken ergibt 0 und danach `+1` ergibt 1; höhere Kampfnummer gewinnt, Gleichstand größere ID, beide Geräte kommen zum selben Ergebnis; Beitrag eines alten Kampfs zählt nicht; `startFight` und Übernahme setzen Power/Conditions zurück, Schaden bleibt; `endScenario` setzt Schaden auf 0; ungültige Daten ergeben `null`.
- [ ] `node --test` schlägt fehl (Modul fehlt).
- [ ] `js/state.js` umsetzen. `changeEnemy` rechnet `beitrag = begrenzt(summe + delta) - beitragMitspieler`, so korrigieren sich Überläufe selbst.
- [ ] `node --test` ist grün, Commit.

### Task 2: Synchronisation

**Files:** Create `js/sync.js`, `vendor/`

**Produces:** `connect({role, code, getOwn, onPeer, onStatus}) -> {send(), close()}`, `newCode() -> string`

- [ ] Bibliotheken über npm laden, Prüfsummen durch npm, Dateien und Lizenzen nach `vendor/` kopieren.
- [ ] Host nutzt feste Peer-ID aus dem Raumcode, Gast verbindet dorthin. Nach Abbruch, Fehler und `visibilitychange` automatisch neu verbinden. Host merkt sich die `playerId` des ersten Gasts und weist andere ab.
- [ ] Commit.

### Task 3: Oberfläche

**Files:** Create `index.html`, `style.css`, `js/app.js`, `README.md`

- [ ] Ansichten Spiel, Sammlung, Verbinden gemäß Design. `#join=CODE` verbindet als Gast.
- [ ] Speicherung mit Validierung beim Laden und sichtbarer Warnung bei Fehlern. Wake Lock.
- [ ] Im Browser mit zwei getrennten Ursprüngen prüfen: Anlegen, Schaden beidseitig, Neuladen, Neuverbinden, Hochformat. Commit.

### Task 4: Veröffentlichung

- [ ] Öffentliches Repo `Soemii/dragoneclipse`, Branch pushen, PR, Review des Diffs, Merge.
- [ ] Pages aus `main` aktivieren, Live-Seite und Verbindung prüfen.
