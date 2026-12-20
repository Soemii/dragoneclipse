/** Direktverbindung zweier Geräte. PeerJS vermittelt nur den Aufbau. */

const PREFIX = 'dragoneclipse-tracker-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const PING_MS = 4000;
const SILENCE_MS = 13000;
const CONNECT_MS = 15000;
const RETRY_MS = 3000;
// PeerJS lehnt JSON-Nachrichten über rund 16 KB ab.
const ENTRIES_PER_MESSAGE = 10;
// Bewusst ohne TURN: Spieldaten laufen nie über ein fremdes Relay.
const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export const newCode = () => Array.from(
  crypto.getRandomValues(new Uint8Array(CODE_LENGTH)),
  (byte) => ALPHABET[byte % ALPHABET.length],
).join('');

/** Vereinheitlicht eine Eingabe. Ergibt null, wenn es kein Raumcode ist. */
export const parseCode = (input) => {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((char) => ALPHABET.includes(char)) ? code : null;
};

/**
 * Hält die Verbindung und baut sie nach Abbrüchen neu auf.
 * onPeer(data, isOccupied) liefert { isAccepted, handover }. isOccupied: Jemand anderes ist gerade verbunden.
 * handover ist der Stand eines abgelösten Mitspielers und geht an den neuen, dort an onHandover.
 * onEntries(kind, entries) erhält Teile der Sammlung des Mitspielers, ungeprüft.
 * onStatus: 'connecting' | 'waiting' | 'connected' | 'rejected'
 */
export const connect = ({ role, code, getOwn, getLibrary, onPeer, onEntries, onHandover, onStatus }) => {
  const isHost = role === 'host';
  let peer = null;
  let active = null;
  let dialed = null;
  let lastSeen = 0;
  let retryTimer = null;
  let stopped = false;
  let isRejected = false;

  const send = (message, connection = active) => {
    if (connection?.open) connection.send(message);
  };
  const sendState = (connection) => send({ type: 'state', own: getOwn() }, connection);
  const sendLibrary = (connection) => {
    for (const [kind, entries] of Object.entries(getLibrary())) {
      for (let start = 0; start < entries.length; start += ENTRIES_PER_MESSAGE) {
        send({ type: 'library', kind, entries: entries.slice(start, start + ENTRIES_PER_MESSAGE) }, connection);
      }
    }
  };

  const retry = () => {
    if (stopped || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      // Der Vermittler begrenzt neue Anmeldungen, daher eine bestehende weiter nutzen.
      if (!isHost && peer?.open) {
        if (!isRejected) onStatus('connecting');
        dial();
      } else open();
    }, RETRY_MS);
  };

  const cancelRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = null;
  };

  const lost = (connection) => {
    if (stopped || connection !== active) return;
    active = null;
    onStatus(isHost ? 'waiting' : 'connecting');
    if (!isHost) retry();
  };

  const stop = () => {
    stopped = true;
    cancelRetry();
    clearInterval(pingTimer);
    document.removeEventListener('visibilitychange', wake);
    peer?.destroy();
  };

  const receive = (connection, message) => {
    if (stopped) return;
    if (message?.type === 'rejected' && !isHost) {
      isRejected = true;
      if (connection === active) active = null;
      onStatus('rejected');
      connection.close();
      retry();
      return;
    }
    if (message?.type === 'state') {
      const { isAccepted, handover } = onPeer(message.own, active !== null && connection !== active);
      if (!isAccepted) {
        send({ type: 'rejected' }, connection);
        setTimeout(() => connection.close(), 500);
        return;
      }
      if (connection !== active) {
        const previous = active;
        active = connection;
        isRejected = false;
        cancelRetry();
        previous?.close();
        if (isHost) {
          sendState(connection);
          sendLibrary(connection);
        }
        if (handover) send({ type: 'handover', own: handover }, connection);
        onStatus('connected');
      }
    }
    if (connection !== active) return;
    lastSeen = Date.now();
    if (message?.type === 'handover') onHandover(message.own);
    if (message?.type === 'library') onEntries(message.kind, message.entries);
  };

  // Meldungen eines bereits ersetzten Versuchs dürfen keinen Neuaufbau mehr auslösen.
  const attach = (connection, owner) => {
    const isCurrent = () => owner === peer && (isHost || connection === dialed);
    const timeout = setTimeout(() => {
      if (connection === active || !isCurrent()) return;
      connection.close();
      if (!isHost) retry();
    }, CONNECT_MS);
    // Der Host antwortet erst, wenn er den Gast angenommen hat.
    connection.on('open', () => {
      if (isHost) return;
      sendState(connection);
      sendLibrary(connection);
    });
    connection.on('data', (message) => {
      if (isCurrent()) receive(connection, message);
    });
    connection.on('close', () => {
      clearTimeout(timeout);
      if (!isCurrent()) return;
      if (connection === active) lost(connection);
      else if (!isHost && !active) retry();
    });
    connection.on('error', () => connection.close());
  };

  const dial = () => {
    const previous = dialed;
    dialed = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
    previous?.close();
    attach(dialed, peer);
  };

  const open = () => {
    if (stopped) return;
    cancelRetry();
    const old = peer;
    peer = null;
    active = null;
    old?.destroy();
    if (!isRejected) onStatus('connecting');
    const options = { config: RTC_CONFIG };
    const current = isHost ? new window.Peer(PREFIX + code, options) : new window.Peer(options);
    peer = current;
    // Antwortet der Vermittler gar nicht, käme weder 'open' noch 'error'.
    const timeout = setTimeout(() => {
      if (current === peer && !active) retry();
    }, CONNECT_MS);
    current.on('open', () => {
      clearTimeout(timeout);
      if (current !== peer) return;
      if (isHost) onStatus(active ? 'connected' : 'waiting');
      else if (!active) dial();
    });
    current.on('connection', (connection) => {
      if (isHost) attach(connection, current);
      else connection.close();
    });
    // Vermittler weg: bestehende Direktverbindung behalten, nur die Anmeldung erneuern.
    current.on('disconnected', () => setTimeout(() => {
      if (current === peer && !stopped && !current.destroyed) current.reconnect();
    }, RETRY_MS));
    current.on('error', () => {
      isRejected = false;
      if (current === peer && !active) retry();
    });
    current.on('close', () => {
      if (current === peer) retry();
    });
  };

  const check = () => {
    if (!active) return;
    if (Date.now() - lastSeen > SILENCE_MS) {
      const dead = active;
      lost(dead);
      dead.close();
    } else send({ type: 'ping' });
  };
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    check();
    if (!peer || peer.destroyed) open();
  };
  const pingTimer = setInterval(check, PING_MS);
  document.addEventListener('visibilitychange', wake);

  open();
  return { send: () => sendState(active), sendLibrary: () => sendLibrary(active), close: stop };
};
