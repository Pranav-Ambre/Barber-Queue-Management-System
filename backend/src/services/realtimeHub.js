import { logger } from "../utils/logger.js";

/**
 * Server-Sent Events hub.
 *
 * Every open browser tab holds one long-lived HTTP response (text/event-stream).
 * Clients are indexed by "keys" so an event can be aimed at exactly the people who
 * may care about it:
 *
 *   user:<id>      a signed-in user (customer, owner, admin)
 *   shop:<id>      a shop login or one of that shop's co-owners
 *   role:customer  every signed-in customer (used for the public shop list)
 *
 * The hub only ever carries tiny "something changed" signals (a list of topics).
 * The browser then re-reads the data from the normal REST endpoints, so every
 * permission check, redaction rule and payload shape stays exactly as before.
 */

export const TOPICS = Object.freeze({
  BOOKINGS: "bookings", // booking list + queue
  NOTIFICATIONS: "notifications",
  SERVICE_EDITS: "serviceEdits",
  SHOPS: "shops", // public shop list changed
});

const HEARTBEAT_MS = 20_000; // keeps proxies from closing an idle stream; the client watchdog expects one every <60 s
const FLUSH_MS = 50; // coalesce bursts (one request often triggers several publishes)
const MAX_BUFFERED_BYTES = 512 * 1024; // drop a client that cannot keep up

const clients = new Set();
const index = new Map(); // key -> Set<client>
let nextEventId = 1;

function indexClient(client) {
  for (const key of client.keys) {
    let set = index.get(key);
    if (!set) index.set(key, (set = new Set()));
    set.add(client);
  }
}

function unindexClient(client) {
  for (const key of client.keys) {
    const set = index.get(key);
    if (!set) continue;
    set.delete(client);
    if (!set.size) index.delete(key);
  }
}

function write(client, chunk) {
  if (client.closed) return;
  try {
    client.res.write(chunk);
    if (client.res.writableLength > MAX_BUFFERED_BYTES) closeClient(client, "slow-consumer");
  } catch {
    closeClient(client, "write-failed");
  }
}

function closeClient(client, reason, { notify = false } = {}) {
  if (client.closed) return;
  client.closed = true;
  clearInterval(client.heartbeat);
  clearTimeout(client.flushTimer);
  clearTimeout(client.expiryTimer);
  clients.delete(client);
  unindexClient(client);
  try {
    if (notify) client.res.write(`event: bye\ndata: ${JSON.stringify({ reason })}\n\n`);
    client.res.end();
  } catch {
    /* socket already gone */
  }
  logger.debug({ reason, open: clients.size }, "SSE client closed");
}

function flush(client) {
  client.flushTimer = null;
  if (client.closed || !client.pending.size) return;
  const topics = [...client.pending];
  client.pending.clear();
  write(
    client,
    `id: ${nextEventId++}\nevent: sync\ndata: ${JSON.stringify({ topics, at: new Date().toISOString() })}\n\n`,
  );
}

/**
 * Turns an Express response into an SSE stream and registers it.
 * `expiresAt` (ms epoch) is when the sign-in behind this stream ends; the stream is closed then,
 * so an idle tab still discovers an expired session (the client reconnects and gets a 401).
 */
export function registerClient({ req, res, keys, expiresAt }) {
  res.status(200);
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no", // nginx: do not buffer the stream
  });
  res.flushHeaders();

  // A stream must outlive Node's default socket idle timeout.
  req.socket.setTimeout(0);
  req.socket.setNoDelay(true);
  req.socket.setKeepAlive(true);

  const client = {
    res,
    keys: new Set(keys),
    pending: new Set(),
    closed: false,
    flushTimer: null,
    heartbeat: null,
    expiryTimer: null,
  };
  clients.add(client);
  indexClient(client);

  write(client, `retry: 3000\nevent: ready\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

  // A named event (not an SSE comment) so the browser's EventSource can see it and detect a dead link.
  client.heartbeat = setInterval(() => write(client, "event: ping\ndata: {}\n\n"), HEARTBEAT_MS);
  client.heartbeat.unref?.();

  if (expiresAt) {
    const wait = Math.max(0, expiresAt - Date.now());
    client.expiryTimer = setTimeout(() => closeClient(client, "session-expired", { notify: true }), wait);
    client.expiryTimer.unref?.();
  }

  const onGone = () => closeClient(client, "client-disconnected");
  req.on("close", onGone);
  res.on("close", onGone);
  res.on("error", onGone);
  return client;
}

/** Queue a "sync" signal for every client holding any of `keys`. */
export function publish(keys, topics) {
  const list = [...new Set(topics)].filter(Boolean);
  if (!list.length) return 0;
  const targets = new Set();
  for (const key of keys) for (const client of index.get(key) || []) targets.add(client);
  for (const client of targets) {
    for (const topic of list) client.pending.add(topic);
    if (!client.flushTimer) {
      client.flushTimer = setTimeout(() => flush(client), FLUSH_MS);
      client.flushTimer.unref?.();
    }
  }
  return targets.size;
}

export const hasClients = (key) => (index.get(key)?.size || 0) > 0;
export const connectedKeys = (prefix) => [...index.keys()].filter((k) => k.startsWith(prefix));
export const clientCount = () => clients.size;

/** Graceful shutdown: tell every browser to reconnect elsewhere and release the sockets. */
export function closeAllClients(reason = "server-shutdown") {
  for (const client of [...clients]) closeClient(client, reason, { notify: true });
}
