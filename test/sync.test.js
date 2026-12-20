import test from 'node:test';
import assert from 'node:assert/strict';
import { connect } from '../js/sync.js';

class Emitter {
  handlers = {};

  on(name, handler) { (this.handlers[name] ??= []).push(handler); }

  emit(name, value) { for (const handler of this.handlers[name] ?? []) handler(value); }
}
class FakeConnection extends Emitter {
  open = true;

  sent = [];

  send(message) { this.sent.push(message.type); }

  close() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
}
class FakePeer extends Emitter {
  static all = [];

  connections = [];

  open = false;

  constructor() { super(); FakePeer.all.push(this); }

  emit(name, value) {
    if (name === 'open') this.open = true;
    super.emit(name, value);
  }

  connect() {
    const connection = new FakeConnection();
    this.connections.push(connection);
    return connection;
  }

  destroy() {
    this.destroyed = true;
    this.open = false;
    for (const connection of this.connections) connection.close();
    this.emit('close');
  }
}

const start = (t, overrides = {}) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  FakePeer.all = [];
  globalThis.window = { Peer: FakePeer };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const statuses = [];
  const link = connect({
    role: 'guest', code: 'ABCDEFGH', getOwn: () => ({}), getLibrary: () => ({}),
    onPeer: () => ({ isAccepted: true }), onEntries() {}, onHandover() {}, onStatus: (status) => statuses.push(status), ...overrides,
  });
  t.after(() => link.close());
  return statuses;
};
const tickWithPings = (t, connection, seconds) => {
  for (let second = 0; second < seconds; second += 1) {
    connection.emit('data', { type: 'ping' });
    t.mock.timers.tick(1000);
  }
};

test('nach fehlgeschlagenem erstem Versuch bleibt die zweite Verbindung bestehen', (t) => {
  const statuses = start(t);
  FakePeer.all[0].emit('open');
  FakePeer.all[0].open = false;
  FakePeer.all[0].emit('error', new Error('network'));
  t.mock.timers.tick(3000);
  assert.equal(FakePeer.all.length, 2);
  FakePeer.all[1].emit('open');
  const [connection] = FakePeer.all[1].connections;
  connection.emit('data', { type: 'state', own: {} });
  tickWithPings(t, connection, 60);
  assert.equal(FakePeer.all.length, 2);
  assert.equal(statuses.at(-1), 'connected');
  assert.equal(statuses.filter((status) => status === 'connected').length, 1);
});

test('geplanter Neuversuch entfällt, sobald die Verbindung doch noch steht', (t) => {
  start(t);
  FakePeer.all[0].emit('open');
  FakePeer.all[0].emit('error', new Error('network'));
  const [connection] = FakePeer.all[0].connections;
  connection.emit('data', { type: 'state', own: {} });
  tickWithPings(t, connection, 30);
  assert.equal(FakePeer.all.length, 1);
  assert.equal(FakePeer.all[0].connections.length, 1);
});

test('echter Abbruch führt weiterhin zu einem neuen Versuch', (t) => {
  const statuses = start(t);
  FakePeer.all[0].emit('open');
  const [connection] = FakePeer.all[0].connections;
  connection.emit('data', { type: 'state', own: {} });
  connection.close();
  assert.equal(statuses.at(-1), 'connecting');
  t.mock.timers.tick(3000);
  assert.equal(FakePeer.all[0].connections.length, 2);
});

test('abgewiesener Gast versucht es weiter und kommt rein, sobald Platz ist', (t) => {
  const statuses = start(t);
  FakePeer.all[0].emit('open');
  FakePeer.all[0].connections[0].emit('data', { type: 'rejected' });
  t.mock.timers.tick(3000);
  assert.deepEqual(statuses, ['connecting', 'rejected']);
  FakePeer.all[0].connections[1].emit('data', { type: 'state', own: {} });
  assert.equal(statuses.at(-1), 'connected');
});

test('Host meldet, ob schon jemand verbunden ist, und verrät Abgewiesenen nichts', (t) => {
  const calls = [];
  start(t, { role: 'host', onPeer: (own, isOccupied) => { calls.push(isOccupied); return { isAccepted: !isOccupied, handover: {} }; } });
  const [first, second] = [new FakeConnection(), new FakeConnection()];
  for (const connection of [first, second]) {
    FakePeer.all[0].emit('connection', connection);
    connection.emit('open');
    connection.emit('data', { type: 'state', own: {} });
  }
  assert.deepEqual(calls, [false, true]);
  assert.deepEqual(first.sent, ['state', 'handover']);
  assert.deepEqual(second.sent, ['rejected']);
  first.close();
  const third = new FakeConnection();
  FakePeer.all[0].emit('connection', third);
  third.emit('data', { type: 'state', own: {} });
  assert.equal(calls.at(-1), false);
});

test('antwortet der Vermittler gar nicht, folgt ein neuer Versuch', (t) => {
  for (const role of ['guest', 'host']) {
    start(t, { role });
    t.mock.timers.tick(15000);
    t.mock.timers.tick(3000);
    assert.equal(FakePeer.all.length, 2, role);
    t.mock.timers.reset();
  }
});

test('wartender Host bleibt angemeldet', (t) => {
  start(t, { role: 'host' });
  FakePeer.all[0].emit('open');
  t.mock.timers.tick(60000);
  assert.equal(FakePeer.all.length, 1);
});

test('neue Versuche nutzen die bestehende Anmeldung beim Vermittler', (t) => {
  start(t);
  const [peer] = FakePeer.all;
  peer.emit('open');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    peer.emit('error', new Error('peer-unavailable'));
    t.mock.timers.tick(3000);
  }
  assert.equal(FakePeer.all.length, 1);
  assert.equal(peer.connections.length, 6);
  assert.equal(peer.connections.filter(({ open }) => open).length, 1);
});

test('verspätete Nachricht eines aufgegebenen Versuchs wird ignoriert', (t) => {
  const statuses = start(t);
  const [peer] = FakePeer.all;
  peer.emit('open');
  peer.emit('error', new Error('peer-unavailable'));
  t.mock.timers.tick(3000);
  peer.connections[0].emit('data', { type: 'state', own: {} });
  assert.ok(!statuses.includes('connected'));
  peer.connections[1].emit('data', { type: 'state', own: {} });
  assert.equal(statuses.at(-1), 'connected');
});
