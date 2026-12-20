import qrcode from '../vendor/qrcode-generator-2.0.4.mjs';
import { ELEMENTS, NAMES } from './catalog.js?v=aa173783fb';
import { icon } from './icons.js?v=aa173783fb';
import {
  KINDS, PURSE_LIMITS, available, changePurse, emptyLibrary, formatCatalog, isShared, merge, migrate, parseCatalog, parseKind, parseLibrary, purseTotals, put, remove, setQuest, settle, uniqueId, withQuest,
} from './library.js?v=aa173783fb';
import {
  LIMITS, MAX_MYSTLINGS, STATS, adoptPeer, changeEnemy, changeMystling, corruptedEnemy, endScenario,
  enemyTotals, newOwn, parseOwn, remaining, replacePartner, resolveHit, startFight, toggleCorruption, zeroCounters,
} from './state.js?v=aa173783fb';
import { connect, newCode, parseCode } from './sync.js?v=aa173783fb';

const STORAGE_KEY = 'dragoneclipse-tracker';
const CATALOG_FILE = 'data/wesen.json';
const CATALOG_EDIT_URL = `https://github.com/Soemii/dragoneclipse/edit/main/${CATALOG_FILE}`;
const LABELS = {
  willpower: 'Willpower', defense: 'Defense', health: 'Health', strength: 'Strength', swiftness: 'Swiftness',
  power: 'Power', burn: 'Burn', slow: 'Slow', weak: 'Weak', silence: 'Silence',
};
const KIND_NAMES = { mystlings: 'Mystling', enemies: 'Gegner', corruptions: 'Verderbnis' };
const STATUS = {
  off: 'Nicht verbunden',
  connecting: 'Verbinde …',
  waiting: 'Warte auf Mitspieler',
  connected: 'Verbunden',
  rejected: 'Raum ist voll, neuer Versuch …',
  paused: 'In anderem Tab aktiv',
};

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

const warn = (text) => {
  $('warning').textContent = text;
  $('warning').hidden = !text;
};

// --- Speicher -------------------------------------------------------------

const parseRoom = (room) => {
  const code = typeof room?.code === 'string' ? parseCode(room.code) : null;
  if (!code || !['host', 'guest'].includes(room.role)) return null;
  return { role: room.role, code, partnerId: typeof room.partnerId === 'string' ? room.partnerId : null };
};
const load = () => {
  let raw = null;
  let data = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    data = JSON.parse(raw);
  } catch {
    warn('Gespeicherte Daten sind nicht lesbar.');
  }
  const own = parseOwn(data?.own);
  if (raw && !own) {
    warn('Spielstand war beschädigt und wurde neu begonnen.');
    try {
      localStorage.setItem(`${STORAGE_KEY}-defekt`, raw);
    } catch {
      warn('Spielstand war beschädigt. Sicherung nicht möglich.');
    }
  }
  const { library, ids } = data?.library ? { library: parseLibrary(data.library), ids: new Map() } : migrate(data);
  return {
    own: own
      ? { ...own, mystlings: own.mystlings.map((m) => ({ ...m, id: ids.get(m.id) ?? m.id })) }
      : newOwn(crypto.randomUUID()),
    peer: parseOwn(data?.peer),
    library,
    room: parseRoom(data?.room),
  };
};

const state = load();
let status = 'off';
let link = null;
let catalog = emptyLibrary();

// Zu zweit führt jeder einen Mystling, allein spielt man mit zweien.
const mystlingLimit = () => (state.room ? 1 : MAX_MYSTLINGS);
const creatures = (kind) => available(state.library, catalog, kind);
const party = () => creatures('mystlings').map((creature) => withQuest(state.library, creature));

const save = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    warn('Speichern fehlgeschlagen. Beim Schließen gehen Änderungen verloren.');
  }
};

const setOwn = (own) => {
  state.own = own;
  save();
  link?.send();
  renderGame();
};

/** Geänderte Werte auch bei den Mystlings im laufenden Spiel nachziehen, Schaden bleibt. */
const refreshInPlay = () => {
  const known = party();
  const mystlings = state.own.mystlings.map((m) => {
    const current = known.find(({ id }) => id === m.id);
    return current ? { ...current, counters: m.counters } : m;
  });
  if (JSON.stringify(mystlings) !== JSON.stringify(state.own.mystlings)) setOwn({ ...state.own, mystlings });
};

const applyLibrary = (library) => {
  if (library === state.library) return;
  state.library = library;
  save();
  refreshInPlay();
  renderGame();
  renderCollection();
};

const changeLibrary = (library) => {
  if (library === state.library) return;
  applyLibrary(library);
  link?.sendLibrary();
};

/** Lädt die Liste aus dem Repo. "no-cache" fragt immer nach, ob es eine neuere gibt. */
const loadCatalog = async () => {
  try {
    const response = await fetch(CATALOG_FILE, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { lists, problems } = parseCatalog(await response.json());
    catalog = lists;
    if (problems.length) warn(`Fehlerhafte oder doppelte Einträge in ${CATALOG_FILE}: ${problems.join(', ')}`);
    changeLibrary(settle(state.library, catalog));
    refreshInPlay();
    renderCollection();
  } catch (error) {
    console.info('Repo-Liste nicht geladen:', error.message);
    if (!KINDS.some((kind) => catalog[kind].length)) warn('Die Wesen-Liste konnte nicht geladen werden. Eigene Wesen sind weiter da.');
  }
};

// --- Dialoge --------------------------------------------------------------

// Hält einen offenen Dialog aktuell, wenn der Mitspieler etwas ändert.
let refreshDialog = () => {};

const openDialog = (title, ...content) => {
  refreshDialog = () => {};
  $('dialog').replaceChildren(el('h3', { textContent: title }), ...content);
  if (!$('dialog').open) $('dialog').showModal();
};
const closeDialog = () => $('dialog').close();

const confirmDialog = (title, text, action, onConfirm) => openDialog(
  title,
  el('p', { textContent: text }),
  el('div', { className: 'row actions' },
    button('Abbrechen', closeDialog),
    button(action, () => { closeDialog(); onConfirm(); }, 'primary')),
);

const editCreature = (kind, existing, onSaved = () => {}, draft = {}) => {
  const isCorruption = kind === 'corruptions';
  const source = existing ?? (isCorruption ? Object.fromEntries(STATS.map((key) => [key, 0])) : draft);
  const input = (key, label, props) => el('label', {}, label, el('input', {
    name: key, value: source[key] ?? '', autocomplete: 'off', ...props,
  }));
  const select = (key, label) => {
    const current = source[key] ?? '';
    const options = ['', ...ELEMENTS, ...(current && !ELEMENTS.includes(current) ? [current] : [])];
    const node = el('select', { name: key }, ...options.map((value) => el('option', { value, textContent: value || 'Keins' })));
    node.value = current;
    return el('label', {}, label, node);
  };
  const form = el('form', {},
    input('name', 'Name', { required: true, maxLength: 60 }),
    el('div', { className: 'fields' },
      ...(isCorruption ? [] : [select('element', 'Element'), select('subtype', 'Zweitelement')]),
      ...STATS.map((key) => input(key, isCorruption ? `+ ${LABELS[key]}` : LABELS[key], {
        type: 'number', inputMode: 'numeric', required: true, min: key === 'health' && !isCorruption ? 1 : 0, max: 999, step: 1,
      }))),
    el('div', { className: 'row actions' },
      button('Abbrechen', closeDialog),
      el('button', { type: 'submit', textContent: 'Speichern', className: 'primary' })));
  form.onsubmit = (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    for (const key of STATS) data[key] = Number(data[key]);
    const others = creatures(kind).filter(({ id }) => id !== existing?.id);
    const isTaken = others.some(({ name }) => name.toLowerCase() === data.name.trim().toLowerCase());
    const creature = parseKind(kind, { element: '', subtype: '', ...data, exalted: existing?.exalted, id: existing?.id ?? uniqueId(others, data.name) });
    if (!creature || isTaken) {
      form.elements.name.setCustomValidity(isTaken ? 'Diesen Namen gibt es schon.' : 'Bitte Name und Werte prüfen.');
      form.reportValidity();
      form.elements.name.oninput = () => form.elements.name.setCustomValidity('');
      return;
    }
    closeDialog();
    changeLibrary(put(state.library, kind, creature));
    onSaved(creature);
  };
  openDialog(existing ? `${existing.name} bearbeiten` : `${KIND_NAMES[kind]} anlegen`, form);
};

/** Werte der Karte nach erfüllter Quest, einmal einzutragen und danach nur noch umzuschalten. */
const questDialog = (id, onSaved = (library) => library) => {
  const creature = creatures('mystlings').find((entry) => entry.id === id);
  const values = creature.exalted ?? creature;
  const form = el('form', {},
    el('p', { className: 'muted', textContent: 'Werte der umgedrehten Karte (Seite B, Exalted). Die bisherigen Werte bleiben erhalten.' }),
    el('div', { className: 'fields' }, ...STATS.map((key) => el('label', {}, LABELS[key], el('input', {
      name: key, value: values[key], type: 'number', inputMode: 'numeric', required: true, min: key === 'health' ? 1 : 0, max: 999, step: 1,
    })))),
    el('div', { className: 'row actions' },
      button('Abbrechen', closeDialog),
      el('button', { type: 'submit', textContent: 'Speichern', className: 'primary' })));
  form.onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const exalted = Object.fromEntries(STATS.map((key) => [key, Number(data.get(key))]));
    closeDialog();
    changeLibrary(onSaved(put(state.library, 'mystlings', { ...creature, exalted })));
  };
  openDialog(`Quest: ${creature.name}`, form);
};

// --- Spiel ----------------------------------------------------------------

// Karten werden nur bei geänderter Struktur neu gebaut. Sonst würde ein eingehender
// Stand des Mitspielers die Taste ersetzen, auf der gerade ein Finger liegt.
let structure = '';
let updaters = [];

const describe = (c) => [[c.element, c.subtype].filter(Boolean).join(' / '), c.isExalted && 'Exalted'].filter(Boolean).join(' · ');
const badge = (c) => {
  const node = el('div', { className: 'badge' }, ...[c.element, c.subtype].filter((name) => ELEMENTS.includes(name)).map(icon));
  node.hidden = !node.childElementCount;
  return node;
};
const medal = (key, isBoosted, ...content) => {
  const node = el('li', { className: `medal ${key}${isBoosted ? ' boosted' : ''}` }, el('span', { className: 'value' }, ...content), icon(key));
  node.title = LABELS[key];
  node.prepend(el('span', { className: 'hidden-label', textContent: LABELS[key] }));
  return node;
};
/** Kartenkopf mit Name, Element und Wertebogen. Der Ring zeigt den Anteil des Restlebens. */
const creatureFace = (creature, base = creature, corruptions = []) => {
  const life = el('strong');
  const caption = el('p', { className: 'caption' });
  const card = el('article', { className: `creature${creature.isExalted ? ' exalted' : ''}` },
    el('div', { className: 'face' },
      el('h3', { textContent: creature.name }), caption, badge(creature),
      el('ul', { className: 'arc' }, ...STATS.map((key) => (key === 'health'
        ? medal(key, creature[key] > base[key], life, el('small', { textContent: `von ${creature.health}` }))
        : medal(key, creature[key] > base[key], String(creature[key])))))));
  card.dataset.element = creature.element;
  const showDamage = (damage) => {
    const left = remaining(creature, damage);
    life.textContent = left;
    caption.textContent = left ? [describe(creature), ...corruptions.map(({ name }) => name)].filter(Boolean).join(' · ') : 'Besiegt';
    card.classList.toggle('defeated', !left);
    card.style.setProperty('--left', `${(100 * left) / creature.health}%`);
  };
  showDamage(0);
  return { card, showDamage };
};

const creatureCard = (creature, getCounters, change, ...face) => {
  const { card, showDamage } = creatureFace(creature, ...face);
  updaters.push(() => showDamage(getCounters().damage));

  if (!change) {
    const summary = el('p', { className: 'controls' });
    card.append(summary);
    updaters.push(() => {
      const counters = getCounters();
      const active = ['power', 'burn'].filter((key) => counters[key]).map((key) => `${LABELS[key]} ${counters[key]}`)
        .concat(['slow', 'weak', 'silence'].filter((key) => counters[key]).map((key) => LABELS[key]));
      summary.textContent = [`Schaden ${counters.damage}`, ...active].join(' · ');
    });
    return card;
  }

  const step = (key, delta, className) => {
    const node = button(delta > 0 ? `+${delta}` : `−${-delta}`, () => change(key, delta), className);
    node.setAttribute('aria-label', `${creature.name}: ${LABELS[key] ?? 'Schaden'} ${delta > 0 ? '+' : '−'}${Math.abs(delta)}`);
    updaters.push(() => {
      const value = getCounters()[key];
      node.disabled = delta > 0 ? value >= LIMITS[key] : value <= 0;
    });
    return node;
  };
  const damage = el('b');
  updaters.push(() => { damage.textContent = getCounters().damage; });
  const stepper = (key) => {
    const output = el('output');
    updaters.push(() => { output.textContent = `${LABELS[key]} ${getCounters()[key]}`; });
    return el('div', { className: `stepper ${key}` }, step(key, -1), output, step(key, 1));
  };
  const toggle = (key) => {
    const node = button(LABELS[key], () => change(key, getCounters()[key] ? -1 : 1), key);
    updaters.push(() => node.setAttribute('aria-pressed', String(Boolean(getCounters()[key]))));
    return node;
  };
  card.append(el('div', { className: 'controls' },
    el('div', { className: 'damage' },
      step('damage', -5, 'heal'), step('damage', -1, 'heal'),
      el('output', {}, 'Schaden', damage),
      step('damage', 1, 'hurt'), step('damage', 5, 'hurt')),
    el('div', { className: 'row' }, stepper('power'), stepper('burn')),
    el('div', { className: 'row' }, ...['slow', 'weak', 'silence'].map(toggle))));
  return card;
};

/** Auswahl aus der Sammlung und Namen, deren Werte noch fehlen. */
const pickCreature = (kind, title, hint, owned, onPick) => {
  const isNew = ({ name }) => !creatures(kind).some((entry) => entry.name.toLowerCase() === name.toLowerCase());
  const choice = (creature, onclick) => {
    const node = button('', onclick, 'choice');
    node.dataset.element = creature.element;
    node.append(badge(creature), el('span', { textContent: creature.name }),
      ...(creature.health ? [el('span', { className: 'muted', textContent: `Health ${creature.health}` })] : []));
    return node;
  };
  const edit = (draft) => {
    closeDialog();
    editCreature(kind, null, onPick, draft);
  };
  openDialog(title,
    el('p', { className: 'muted', textContent: hint }),
    el('div', { className: 'stack' },
      ...owned.map((creature) => choice(creature, () => { closeDialog(); onPick(creature); })),
      el('details', { open: !owned.length }, el('summary', { textContent: 'Weitere aus dem Spiel' }),
        el('p', { className: 'muted', textContent: 'Werte einmal von der Karte abtippen, danach haben beide Handys sie.' }),
        el('div', { className: 'names' }, ...NAMES.filter(isNew).map((entry) => choice(entry, () => edit(entry))))),
      button('Eigenes Wesen anlegen', () => edit({})),
      button('Abbrechen', closeDialog)));
};

const chooseEnemy = () => pickCreature('enemies', 'Neuer Kampf',
  'Schaden deiner Mystlings bleibt. Power und Conditions werden bei beiden Spielern auf 0 gesetzt.',
  creatures('enemies'),
  (enemy) => setOwn(startFight(state.own, enemy, crypto.randomUUID())));

/** Sicherung als Datei. .txt, weil Chrome auf Android keine .json-Dateien teilt. */
const backupButtons = (result) => {
  const name = `dragoneclipse-${new Date().toISOString().slice(0, 10)}.txt`;
  const file = new File([JSON.stringify({ library: state.library }, null, 2)], name, { type: 'text/plain' });
  const share = button('Sicherung teilen', async () => {
    try {
      await navigator.share({ files: [file] });
      result.textContent = 'Geteilt.';
    } catch (error) {
      if (error.name !== 'AbortError') result.textContent = 'Teilen geht hier nicht. Bitte herunterladen.';
    }
  }, 'primary');
  // ponytail: Die URL wird nicht freigegeben, wenige KB bis zum Neuladen der Seite.
  const download = el('a', { className: 'button', href: URL.createObjectURL(file), download: name, textContent: 'Sicherung herunterladen' });
  return navigator.canShare?.({ files: [file] }) ? [share, download] : [download];
};

const backupResult = () => {
  const result = el('p', { className: 'muted' });
  result.setAttribute('role', 'status');
  return result;
};

const scenarioEndedDialog = () => {
  const result = backupResult();
  openDialog('Szenario beendet',
    el('p', { textContent: 'Sichert jetzt euren Spielstand, am besten außerhalb des Browsers, z. B. als Nachricht an euch beide. Eine Sicherung reicht für beide Handys.' }),
    el('div', { className: 'stack' }, ...backupButtons(result), result, button('Fertig', closeDialog)));
};

const backupDialog = () => {
  const result = backupResult();
  const input = el('input', { type: 'file', accept: '.txt,.json,text/plain,application/json' });
  input.onchange = async () => {
    try {
      const data = JSON.parse(await input.files[0].text());
      if (!data?.library || typeof data.library !== 'object') throw new Error('library fehlt');
      changeLibrary(merge(state.library, parseLibrary(data.library)));
      const { silver, essence } = purseTotals(state.library);
      result.textContent = `Geladen. Silver ${silver}, Essence ${essence}. Neuere Werte auf diesem Handy bleiben erhalten.`;
    } catch (error) {
      console.info('Sicherung nicht lesbar:', error.message);
      result.textContent = 'Das ist keine lesbare Sicherung.';
    }
  };
  openDialog('Spielstand sichern',
    el('p', { textContent: 'Enthält Silver, Essence, erfüllte Quests und eure eigenen Wesen. Nicht enthalten sind Schaden und laufender Kampf.' }),
    el('div', { className: 'stack' }, ...backupButtons(result), el('label', {}, 'Sicherung laden', input), result, button('Schließen', closeDialog)));
};

const askEndScenario = () => confirmDialog(
  'Szenario beenden?',
  'Deine Mystlings werden vollständig geheilt und der Kampf endet. Dein Mitspieler beendet das Szenario für seine Mystlings selbst. Silver und Essence bleiben hier gespeichert, die Marken können in die Schachtel. Equipment, Items und Secrets kommen hinter den Trenner „Inventory“.',
  'Beenden',
  () => {
    setOwn(endScenario(state.own, crypto.randomUUID()));
    scenarioEndedDialog();
  },
);

const chooseMystling = () => pickCreature('mystlings', 'Mystling wählen',
  state.room ? 'Zu zweit spielt jeder einen Mystling, mit verschiedenen Hauptelementen.' : 'Allein nimmst du zwei Mystlings mit ins Szenario.',
  party().filter(({ id }) => !state.own.mystlings.some((m) => m.id === id)),
  (creature) => toggleInPlay(creature));

const emptySlot = (text, onclick, className = '') => {
  const node = button('', onclick, `slot ${className}`);
  node.append(el('span', { className: 'eclipse' }), el('span', { textContent: text }));
  return node;
};

const effect = (card) => STATS.filter((key) => card[key]).map((key) => `+${card[key]} ${LABELS[key]}`).join(', ') || 'Ohne Wirkung';

const corruptionDialog = () => {
  const attached = state.own.fight.corruption.cards;
  const toggle = (card) => {
    setOwn(toggleCorruption(state.own, card));
    corruptionDialog();
  };
  const known = creatures('corruptions');
  const cards = [...attached, ...known.filter(({ id }) => !attached.some((card) => card.id === id))]
    .sort((a, b) => a.name.localeCompare(b.name));
  openDialog('Verderbnis',
    el('p', { className: 'muted', textContent: 'Gilt nur für diesen Kampf. Mehrere Karten sind möglich.' }),
    el('div', { className: 'stack' },
      ...cards.map((card) => {
        const node = button('', () => toggle(card), 'choice corruption');
        node.append(el('span', { textContent: card.name }), el('span', { className: 'muted', textContent: effect(card) }));
        node.setAttribute('aria-pressed', String(attached.some(({ id }) => id === card.id)));
        return node;
      }),
      button('Neue Karte anlegen', () => { closeDialog(); editCreature('corruptions', null, toggle); }),
      button('Fertig', closeDialog, 'primary')));
};

const enemyCard = ({ enemy, corruption }) => {
  const card = creatureCard(corruptedEnemy({ enemy, corruption }), () => enemyTotals(state.own, state.peer),
    (key, delta) => setOwn(changeEnemy(state.own, state.peer, key, delta)), enemy, corruption.cards);
  const count = corruption.cards.length;
  card.querySelector('.controls').append(button(count ? `Verderbnis (${count})` : 'Verderbnis hinzufügen', corruptionDialog));
  return card;
};

const MAX_MODIFIER = 99;

/** Angriff des Mystlings auf den Gegner oder umgekehrt, mit sichtbarer Rechnung. */
const hitDialog = (id, isDefending) => {
  const fightId = state.own.fight.id;
  const options = { isDefending, isDeal: false, amount: 0, pierce: 0, extra: 0, isDrain: false };
  const resolve = () => resolveHit(state.own, state.peer, id, options);
  const views = [];
  const set = (changes) => {
    Object.assign(options, changes);
    refreshDialog();
  };

  const toggle = (text, isActive, onclick) => {
    const node = button(text, onclick, 'toggle');
    views.push(() => node.setAttribute('aria-pressed', String(isActive())));
    return node;
  };
  const stepper = (key, getLabel, getMin) => {
    const output = el('output');
    const step = (delta) => {
      const node = button(delta > 0 ? '+1' : '−1', () => set({ [key]: options[key] + delta }));
      views.push(() => {
        node.setAttribute('aria-label', `${getLabel()} ${delta > 0 ? '+1' : '−1'}`);
        node.disabled = delta > 0 ? options[key] >= MAX_MODIFIER : options[key] <= getMin();
      });
      return node;
    };
    views.push(() => { output.replaceChildren(getLabel(), el('b', { textContent: options[key] })); });
    return el('div', { className: 'stepper' }, step(-1), output, step(1));
  };

  const sum = el('p', { className: 'muted' });
  const outcome = el('p');
  const apply = button('', () => {
    const { own } = resolve();
    closeDialog();
    setOwn(own);
  }, 'primary');
  views.push(() => {
    const { attacker, target, attack, protection, damage, healed } = resolve();
    const isWeak = !options.isDeal && attacker.counters.weak;
    sum.textContent = `${options.isDeal ? 'Deal' : 'Angriff'} ${attack}${isWeak ? ' (Weak)' : ''} − ${options.isDeal ? 'Willpower' : 'Defense'} ${protection} = ${damage}`;
    const before = remaining(target, target.counters.damage);
    outcome.textContent = `${target.name}: ${before} → ${remaining(target, target.counters.damage + damage)} Leben${healed ? `, ${attacker.name} heilt ${healed}` : ''}`;
    apply.textContent = damage ? `${damage} Schaden eintragen` : 'Kein Schaden';
  });

  const { attacker, target } = resolve();
  openDialog(`${attacker.name} greift ${target.name} an`,
    el('div', { className: 'stack' },
      el('div', { className: 'row' },
        toggle('Attack', () => !options.isDeal, () => set({ isDeal: false, amount: 0 })),
        toggle('Deal X', () => options.isDeal, () => set({ isDeal: true, amount: 1 }))),
      stepper('amount', () => (options.isDeal ? 'Deal' : 'Bonus auf Strength'), () => (options.isDeal ? 0 : -MAX_MODIFIER)),
      stepper('extra', () => `Bonus auf ${options.isDeal ? 'Willpower' : 'Defense'}`, () => -MAX_MODIFIER),
      stepper('pierce', () => 'Pierce', () => 0),
      toggle('Drain', () => options.isDrain, () => set({ isDrain: !options.isDrain })),
      el('div', { className: 'result' }, sum, outcome),
      el('div', { className: 'row' }, button('Abbrechen', closeDialog), apply)));
  refreshDialog = () => {
    if (!$('dialog').open) return;
    if (state.own.fight.id !== fightId || !state.own.mystlings.some((m) => m.id === id)) closeDialog();
    else views.forEach((view) => view());
  };
  refreshDialog();
};

const mystlingCard = ({ id, counters, ...creature }) => {
  const card = creatureCard(creature,
    () => state.own.mystlings.find((m) => m.id === id).counters,
    (key, delta) => setOwn(changeMystling(state.own, id, key, delta)));
  const quest = button('Quest erfüllt', () => {
    const isKnown = creatures('mystlings').some((entry) => entry.id === id);
    if (creature.exalted) changeLibrary(setQuest(state.library, id, !creature.isExalted));
    else if (isKnown) questDialog(id, (library) => setQuest(library, id, true));
    else warn(`${creature.name} ist nicht mehr in der Sammlung.`);
  });
  quest.setAttribute('aria-pressed', String(Boolean(creature.isExalted)));
  const hits = [['Angreifen', false], ['Verteidigen', true]].map(([text, isDefending]) => {
    const node = button(text, () => hitDialog(id, isDefending), 'hit');
    node.disabled = !state.own.fight.enemy;
    return node;
  });
  card.querySelector('.controls').prepend(el('div', { className: 'row' }, ...hits));
  card.querySelector('.controls').append(quest);
  return card;
};

const purseBar = () => {
  const stepper = (key, label) => {
    const output = el('output');
    const step = (delta) => {
      const node = button(delta > 0 ? '+1' : '−1', () => changeLibrary(changePurse(state.library, state.own.playerId, key, delta)));
      node.setAttribute('aria-label', `${label} ${delta > 0 ? '+1' : '−1'}`);
      updaters.push(() => {
        const total = purseTotals(state.library)[key];
        node.disabled = delta > 0 ? total >= PURSE_LIMITS[key] : total <= 0;
      });
      return node;
    };
    updaters.push(() => { output.replaceChildren(label, el('b', { textContent: purseTotals(state.library)[key] })); });
    return el('div', { className: 'stepper' }, step(-1), output, step(1));
  };
  const bar = el('section', { className: 'purse row' }, stepper('silver', 'Silver'), stepper('essence', 'Essence'));
  bar.setAttribute('aria-label', 'Gemeinsamer Vorrat');
  return bar;
};

const buildGame = () => {
  updaters = [];
  const { own, peer } = state;
  const { enemy } = own.fight;
  const area = (name, title, cards, ...actions) => el('section', { className: name },
    el('div', { className: 'title' }, el('h2', { textContent: title }), ...actions),
    el('div', { className: 'cards' }, ...cards));

  const areas = [
    area('enemy', 'Gegner', [enemy
      ? enemyCard(own.fight)
      : emptySlot('Gegner wählen', chooseEnemy, 'large')],
    ...(enemy ? [button('Neuer Kampf', chooseEnemy, 'quiet')] : [])),
    area('mine', 'Meine Mystlings', [
      ...own.mystlings.map(mystlingCard),
      ...Array.from({ length: Math.max(0, mystlingLimit() - own.mystlings.length) }, () => emptySlot('Mystling wählen', chooseMystling)),
    ], button('Szenario beenden', askEndScenario, 'quiet')),
  ];
  if (own.mystlings.length > mystlingLimit()) {
    areas[1].querySelector('.title').after(el('p', {
      className: 'muted hint', textContent: 'Zu zweit spielt jeder nur einen Mystling. Nimm einen in der Sammlung über „Im Spiel“ heraus.',
    }));
  }
  if (peer?.mystlings.length) {
    areas.push(area('peer', 'Mitspieler', peer.mystlings.map(({ id, ...creature }) => creatureCard(creature,
      () => state.peer.mystlings.find((m) => m.id === id).counters))));
  }
  $('game').replaceChildren(purseBar(), ...areas);
};

const renderGame = () => {
  const withoutCounters = (player) => player && player.mystlings.map(({ counters, ...creature }) => creature);
  const next = JSON.stringify([mystlingLimit(), state.own.fight, withoutCounters(state.own), withoutCounters(state.peer)]);
  if (next !== structure) {
    structure = next;
    buildGame();
  }
  updaters.forEach((update) => update());
  refreshDialog();
};

// --- Sammlung -------------------------------------------------------------

const toggleInPlay = (creature) => {
  const { mystlings } = state.own;
  const isActive = mystlings.some((m) => m.id === creature.id);
  setOwn({
    ...state.own,
    mystlings: isActive
      ? mystlings.filter((m) => m.id !== creature.id)
      : [...mystlings, { ...creature, counters: zeroCounters() }],
  });
  renderCollection();
};

const removeCreature = (kind, creature, inRepo) => confirmDialog(
  inRepo ? `${creature.name} zurücksetzen?` : `${creature.name} löschen?`,
  inRepo ? 'Danach gelten wieder die Werte aus der Repo-Liste, auf beiden Handys.' : 'Der Eintrag verschwindet auf beiden Handys.',
  inRepo ? 'Zurücksetzen' : 'Löschen',
  () => {
    changeLibrary(remove(state.library, kind, creature.id));
    if (kind === 'mystlings' && !inRepo) {
      setOwn({ ...state.own, mystlings: state.own.mystlings.filter((m) => m.id !== creature.id) });
      renderCollection();
    }
  },
);

const exportDialog = () => {
  const text = formatCatalog(state.library, catalog);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const copy = button('Text kopieren', async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Kopiert';
    } catch {
      copy.textContent = 'Kopieren nicht möglich, bitte herunterladen';
    }
  });
  openDialog('Liste exportieren',
    el('p', { textContent: `Ersetzt den Inhalt von ${CATALOG_FILE} im Repo. Danach sehen alle Geräte die neuen Wesen.` }),
    el('div', { className: 'stack' },
      copy,
      el('a', { className: 'button', href: CATALOG_EDIT_URL, target: '_blank', rel: 'noopener', textContent: 'Datei auf GitHub bearbeiten' }),
      el('a', { className: 'button', href: url, download: 'wesen.json', textContent: 'Datei herunterladen' }),
      button('Schließen', closeDialog)));
  $('dialog').addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
};

const renderCollection = () => {
  const entry = (kind) => (creature) => {
    const { card } = kind === 'corruptions'
      ? { card: el('article', { className: 'creature corruption' }, el('h3', { textContent: creature.name }), el('p', { textContent: effect(creature) })) }
      : creatureFace(kind === 'mystlings' ? withQuest(state.library, creature) : creature);
    const row = el('div', { className: 'row controls' });
    if (kind === 'mystlings') {
      const active = state.own.mystlings.find((m) => m.id === creature.id);
      const toggle = button(active ? 'Im Spiel' : 'Wählen', () => (active?.counters.damage
        ? confirmDialog(`${creature.name} aus dem Spiel nehmen?`, 'Der gespeicherte Schaden geht dabei verloren.', 'Herausnehmen', () => toggleInPlay(creature))
        : toggleInPlay(withQuest(state.library, creature))));
      toggle.setAttribute('aria-pressed', String(Boolean(active)));
      toggle.disabled = !active && state.own.mystlings.length >= mystlingLimit();
      row.append(toggle);
    }
    row.append(button('Bearbeiten', () => editCreature(kind, creature)));
    if (kind === 'mystlings') row.append(button('Quest-Werte', () => questDialog(creature.id)));
    if (state.library[kind].some(({ id, deleted }) => id === creature.id && !deleted)) {
      const inRepo = catalog[kind].some(({ id }) => id === creature.id);
      row.append(button(inRepo ? 'Zurücksetzen' : 'Löschen', () => removeCreature(kind, creature, inRepo)));
    }
    card.append(row);
    return card;
  };
  const group = (kind, title, label) => el('section', {},
    el('div', { className: 'title' }, el('h2', { textContent: title }),
      button(label, () => (kind === 'corruptions'
        ? editCreature(kind)
        : pickCreature(kind, label, 'Neue Wesen landen in der gemeinsamen Sammlung.', [], () => {})), 'primary')),
    creatures(kind).length
      ? el('div', { className: 'cards' }, ...creatures(kind).map(entry(kind)))
      : el('p', { className: 'muted', textContent: 'Noch leer.' }));
  $('collection').replaceChildren(
    group('mystlings', `Mystlings (${state.own.mystlings.length}/${mystlingLimit()})`, 'Mystling anlegen'),
    group('enemies', 'Gegner', 'Gegner anlegen'),
    group('corruptions', 'Verderbnis', 'Karte anlegen'),
    el('section', {},
      el('div', { className: 'title' }, el('h2', { textContent: 'Spielstand' }), button('Sichern oder laden', backupDialog, 'quiet')),
      el('p', { className: 'muted', textContent: 'Silver, Essence, Quests und eigene Wesen als Datei, falls ein Browser seine Daten löscht.' })),
    el('section', {},
      el('div', { className: 'title' }, el('h2', { textContent: 'Liste exportieren' }), button('Exportieren', exportDialog, 'quiet')),
      el('p', { className: 'muted', textContent: 'Alle Mystlings, Gegner und Verderbnis-Karten als Datei für das Repo.' })));
};

// --- Verbindung -----------------------------------------------------------

const setStatus = (next) => {
  status = next;
  $('status').textContent = STATUS[status];
  $('status').dataset.status = status;
  // Der Mitspieler könnte sich bereits auf eine neuere Repo-Liste beziehen.
  if (status === 'connected') loadCatalog();
};

const onPeer = (data, isOccupied) => {
  const peer = parseOwn(data);
  if (!peer) return { isAccepted: Boolean(state.peer && state.room?.partnerId) };
  const expected = state.room.partnerId;
  const isNewcomer = Boolean(expected) && expected !== peer.playerId;
  if (peer.playerId === state.own.playerId || (isNewcomer && isOccupied)) return { isAccepted: false };
  const previous = isNewcomer ? state.peer : null;
  state.room.partnerId = peer.playerId;
  state.peer = peer;
  const own = adoptPeer(isNewcomer ? replacePartner(state.own, previous, peer, crypto.randomUUID()) : state.own, peer);
  if (own !== state.own) setOwn(own);
  else {
    save();
    renderGame();
  }
  return { isAccepted: true, handover: previous };
};

/** Nach einem Wechsel des Browsers kommen die eigenen Mystlings samt Schaden vom Mitspieler zurück. */
const onHandover = (data) => {
  const previous = parseOwn(data);
  if (!previous || state.own.mystlings.length) return;
  setOwn({ ...state.own, mystlings: previous.mystlings });
  refreshInPlay();
  renderCollection();
};

const onEntries = (kind, entries) => {
  if (isShared(kind)) applyLibrary(merge(state.library, parseLibrary({ [kind]: entries })));
};

// Zwei Tabs desselben Handys würden sich gegenseitig aus dem Raum werfen. Der zuletzt
// gestartete übernimmt, der andere pausiert und lädt neu, sobald er wieder sichtbar wird.
const FROZEN_MS = 2000;
const tabs = new BroadcastChannel(STORAGE_KEY);
tabs.onmessage = ({ data }) => {
  if (!link) return;
  link.close();
  link = null;
  setStatus('paused');
  const wasFrozen = Date.now() - data.startedAt > FROZEN_MS;
  if (wasFrozen && document.visibilityState === 'visible') location.reload();
};
document.addEventListener('visibilitychange', () => {
  if (status === 'paused' && document.visibilityState === 'visible') location.reload();
});

const startLink = () => {
  if (status === 'paused') return location.reload();
  link?.close();
  link = null;
  if (!state.room) return setStatus('off');
  tabs.postMessage({ startedAt: Date.now() });
  if (!window.Peer) {
    warn('Verbindungsmodul konnte nicht geladen werden. Bitte Seite neu laden.');
    return setStatus('off');
  }
  link = connect({ ...state.room, getOwn: () => state.own, getLibrary: () => state.library, onPeer, onEntries, onHandover, onStatus: setStatus });
};

const enterRoom = (room) => {
  state.room = room;
  state.peer = null;
  save();
  startLink();
  renderGame();
  renderCollection();
  renderLink();
};

const drawQr = (text) => {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const margin = 4;
  const scale = 8;
  const count = qr.getModuleCount();
  const size = (count + 2 * margin) * scale;
  const canvas = el('canvas', { width: size, height: size });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'QR-Code zum Beitreten');
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.fillStyle = '#000';
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (qr.isDark(row, column)) context.fillRect((column + margin) * scale, (row + margin) * scale, scale, scale);
    }
  }
  return canvas;
};

const renderLink = () => {
  const { room } = state;
  if (room) {
    const url = `${location.origin}${location.pathname}#join=${room.code}`;
    $('link').replaceChildren(
      el('h2', { textContent: room.role === 'host' ? 'Mitspieler einladen' : 'Beigetreten' }),
      ...(room.role === 'host' ? [
        el('p', { textContent: 'Mit der Kamera-App des anderen Handys scannen oder den Code dort eintippen.' }),
        drawQr(url),
      ] : []),
      el('p', { className: 'code', textContent: room.code }),
      el('div', { className: 'stack' },
        button('Verbindung neu aufbauen', startLink),
        button('Raum verlassen', () => confirmDialog('Raum verlassen?', 'Deine eigenen Werte bleiben. Gegnerwerte vom Mitspieler fallen weg.', 'Verlassen', () => enterRoom(null)))));
    return;
  }
  const input = el('input', { name: 'code', required: true, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false });
  const form = el('form', { className: 'stack' }, el('label', {}, 'Code vom anderen Handy', input), el('button', { type: 'submit', textContent: 'Beitreten' }));
  input.oninput = () => input.setCustomValidity('');
  form.onsubmit = (event) => {
    event.preventDefault();
    const code = parseCode(input.value);
    if (code) enterRoom({ role: 'guest', code, partnerId: null });
    else {
      input.setCustomValidity('Der Code hat 8 Zeichen.');
      form.reportValidity();
    }
  };
  $('link').replaceChildren(
    el('h2', { textContent: 'Zu zweit spielen' }),
    el('p', { textContent: 'Ein Handy startet, das andere scannt den QR-Code.' }),
    el('div', { className: 'stack' }, button('Spiel starten', () => enterRoom({ role: 'host', code: newCode(), partnerId: null }), 'primary')),
    form,
    el('p', { className: 'muted', textContent: 'Werte laufen direkt zwischen den Handys. PeerJS und ein Google-STUN-Dienst helfen beim Aufbau und sehen dabei eure IP-Adressen.' }));
};

const joinFromHash = () => {
  const match = location.hash.match(/^#join=(.+)$/);
  if (!match) return;
  const code = parseCode(match[1]);
  history.replaceState(null, '', location.pathname);
  if (!code) warn('Der Einladungslink ist ungültig.');
  else if (state.room?.code !== code) enterRoom({ role: 'guest', code, partnerId: null });
};

// --- Start ----------------------------------------------------------------

const show = (view) => {
  for (const tab of document.querySelectorAll('[data-view]')) {
    const isCurrent = tab.dataset.view === view;
    $(tab.dataset.view).hidden = !isCurrent;
    if (isCurrent) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
};

let wakeLock = null;
const keepAwake = async () => {
  if (!navigator.wakeLock || document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch (error) {
    console.info('Bildschirm kann nicht wach gehalten werden:', error.message);
  }
};

for (const tab of document.querySelectorAll('[data-view]')) tab.onclick = () => show(tab.dataset.view);
document.addEventListener('click', keepAwake);
// Bittet den Browser, den Spielstand nicht von sich aus aufzuräumen.
document.addEventListener('click', () => navigator.storage?.persist?.().catch(() => {}), { once: true });
document.addEventListener('visibilitychange', keepAwake);
window.addEventListener('hashchange', joinFromHash);

save();
setStatus('off');
show('game');
renderGame();
renderCollection();
renderLink();
loadCatalog();
const roomBefore = state.room;
joinFromHash();
if (state.room && state.room === roomBefore) startLink();
