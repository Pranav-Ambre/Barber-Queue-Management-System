import { api } from "./api";

/**
 * Real-time updates over Server-Sent Events (replaces the old setInterval polling).
 *
 * One EventSource is shared by the whole tab. The server only sends small "something changed"
 * signals (topics: bookings, notifications, serviceEdits, shops); a subscriber reacts by re-reading
 * the data from the normal REST endpoints, so permissions and response shapes are unchanged.
 *
 *   const off = subscribe(["bookings", "notifications"], ({ reason }) => reload());
 *   off(); // on cleanup
 *
 * `reason` is one of:
 *   "event"      the server reported a change in one of the subscribed topics
 *   "connected"  the stream (re)opened. Anything missed while it was down is unknown, so re-read.
 *   "visible"    the tab came back after being hidden (or after a long time away)
 *
 * While the tab is hidden nothing is fetched (saves battery and DB load); the missed refresh runs
 * once when the tab is visible again.
 *
 * EventSource cannot send an Authorization header, so the stream is opened with a short-lived,
 * single-use ticket obtained through the normal authenticated API (see backend eventController).
 */

const WATCHDOG_MS = 60_000; // the server pings every 20 s; silence for 60 s means the link is dead
const AWAY_RESYNC_MS = 30_000; // a tab hidden longer than this re-reads everything when it returns
const MAX_BACKOFF_MS = 30_000;

const subscribers = new Set(); // { topics:Set<string>, handler:Function, dirty:boolean }
let source = null;
let running = false;
let connectingGen = null; // generation of the connection attempt in flight, if any
let generation = 0;
let attempt = 0;
let connectedToken = null;
let retryTimer = null;
let stopTimer = null;
let watchdogTimer = null;
let hiddenSince = null;

const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

function call(sub, info) {
  try {
    sub.handler(info);
  } catch (error) {
    console.error("Realtime subscriber failed:", error);
  }
}

function dispatch(reason, topics = []) {
  for (const sub of [...subscribers]) {
    if (reason === "event" && !topics.some((t) => sub.topics.has(t))) continue;
    if (isHidden()) {
      sub.dirty = true; // refresh once the tab is visible again
      continue;
    }
    sub.dirty = false;
    call(sub, { reason, topics });
  }
}

function armWatchdog() {
  clearTimeout(watchdogTimer);
  watchdogTimer = setTimeout(() => {
    closeSource();
    scheduleReconnect();
  }, WATCHDOG_MS);
}

function closeSource() {
  clearTimeout(watchdogTimer);
  if (source) {
    source.onerror = null;
    source.close();
    source = null;
  }
}

function scheduleReconnect() {
  if (!running) return;
  clearTimeout(retryTimer);
  attempt += 1;
  const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (attempt - 1));
  retryTimer = setTimeout(open, base * (0.75 + Math.random() * 0.5)); // jitter spreads reconnect storms
}

async function open() {
  if (!running || source || connectingGen !== null) return;
  const mine = ++generation;
  connectingGen = mine;
  const token = sessionStorage.getItem("token");
  try {
    if (!token) {
      shutdown();
      return;
    }
    const { data } = await api.post("/events/ticket", null, { toastOnError: false });
    if (!running || mine !== generation) return;

    connectedToken = token;
    const es = new EventSource(
      `${api.defaults.baseURL}/events/stream?ticket=${encodeURIComponent(data.ticket)}`,
    );
    source = es;
    armWatchdog();

    es.addEventListener("ready", () => {
      attempt = 0;
      armWatchdog();
      dispatch("connected");
    });
    es.addEventListener("sync", (event) => {
      armWatchdog();
      let topics = [];
      try {
        topics = JSON.parse(event.data).topics || [];
      } catch {
        /* ignore a malformed payload */
      }
      dispatch("event", topics);
    });
    es.addEventListener("ping", armWatchdog);
    // "bye" (session expired / server shutting down) is followed by the stream closing, which lands
    // in onerror below. Reconnecting then re-checks the session: an expired one answers 401 and the
    // API client signs the user out, exactly as the old polling did.
    es.onerror = () => {
      if (source !== es) return;
      closeSource();
      scheduleReconnect();
    };
  } catch (error) {
    if (error?.response?.status === 401) shutdown(); // API client already redirected to sign-in
    else scheduleReconnect();
  } finally {
    if (connectingGen === mine) connectingGen = null;
  }
}

function shutdown() {
  running = false;
  generation += 1;
  connectingGen = null;
  attempt = 0;
  connectedToken = null;
  clearTimeout(retryTimer);
  clearTimeout(stopTimer);
  closeSource();
}

export function subscribe(topics, handler) {
  const sub = { topics: new Set(topics), handler, dirty: false };
  subscribers.add(sub);
  clearTimeout(stopTimer);
  if (!running) {
    running = true;
    attempt = 0;
    open();
  }
  return () => {
    subscribers.delete(sub);
    if (subscribers.size) return;
    // Wait a moment: React re-mounts effects in development and pages swap on navigation.
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => {
      if (!subscribers.size) shutdown();
    }, 1000);
  };
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (isHidden()) {
      hiddenSince = Date.now();
      return;
    }
    const away = hiddenSince ? Date.now() - hiddenSince : 0;
    hiddenSince = null;
    for (const sub of [...subscribers]) {
      if (!sub.dirty && away < AWAY_RESYNC_MS) continue;
      sub.dirty = false;
      call(sub, { reason: "visible", topics: [] });
    }
    // A stream that died while the tab slept is replaced right away instead of after the backoff.
    if (running && !source && connectingGen === null) {
      clearTimeout(retryTimer);
      open();
    }
  });
}

if (typeof window !== "undefined") {
  // Signing in/out (or switching accounts) in this tab: the stream belongs to one specific sign-in.
  window.addEventListener("barber-auth-change", () => {
    const token = sessionStorage.getItem("token");
    if (!token) {
      shutdown();
      return;
    }
    if (token !== connectedToken && subscribers.size) {
      generation += 1; // abandon any attempt still using the previous sign-in
      connectingGen = null;
      closeSource();
      running = true;
      attempt = 0;
      open();
    }
  });
}
