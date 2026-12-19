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

  send() {}

  close() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
}
class FakePeer extends Emitter {
  static all = [];

  connections = [];

  constructor() { super(); FakePeer.all.push(this); }

  connect() {
    const connection = new FakeConnection();
    this.connections.push(connection);
    return connection;
  }

  destroy() {
    this.destroyed = true;
    for (const connection of this.connections) connection.close();
    this.emit('close');
  }
}

const start = (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  FakePeer.all = [];
  globalThis.window = { Peer: FakePeer };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const statuses = [];
  const link = connect({
    role: 'guest', code: 'ABCDEFGH', getOwn: () => ({}), getLibrary: () => ({}),
    onPeer: () => true, onEntries() {}, onStatus: (status) => statuses.push(status),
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
  FakePeer.all[0].emit('error', new Error('peer-unavailable'));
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
});

test('echter Abbruch führt weiterhin zu einem neuen Versuch', (t) => {
  const statuses = start(t);
  FakePeer.all[0].emit('open');
  const [connection] = FakePeer.all[0].connections;
  connection.emit('data', { type: 'state', own: {} });
  connection.close();
  assert.equal(statuses.at(-1), 'connecting');
  t.mock.timers.tick(3000);
  assert.equal(FakePeer.all.length, 2);
});
