import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET ||= "realtime-test-secret-realtime-test-secret";
process.env.LOG_LEVEL ||= "silent";

const { pool } = await import("../src/config/db.js");
const { app } = await import("../src/server.js");
const hub = await import("../src/services/realtimeHub.js");
const events = await import("../src/services/realtimeEvents.js");
const { getShopList, resetShopListCache } = await import("../src/services/shopListCache.js");

const sign = (claims, options = { expiresIn: "20m" }) =>
  jwt.sign(claims, process.env.JWT_SECRET, options);

const USERS = {
  "cust-1": "customer",
  "cust-2": "customer",
  "owner-1": "owner",
};
let shopListQueries = 0;
const realQuery = pool.query;
pool.query = async (sql, params = []) => {
  const text = String(sql);
  if (/FROM users WHERE id=\?/.test(text))
    return [USERS[params[0]] ? [{ id: params[0], role: USERS[params[0]], status: "active" }] : []];
  if (/FROM shops WHERE id=\? LIMIT 1/.test(text) && /status,active/.test(text))
    return [[{ status: "approved", active: 1 }]];
  if (/SELECT owner_id FROM shops/.test(text)) return [[{ owner_id: "owner-1" }]];
  if (/SELECT DISTINCT customer_id FROM payment_bookings/.test(text)) return [[{ customer_id: "cust-1" }]];
  if (/SELECT shop_id, customer_id FROM payment_bookings/.test(text))
    return [[{ shop_id: "shop-1", customer_id: "cust-1" }]];
  if (/FROM shops WHERE status='approved'/.test(text)) {
    shopListQueries += 1;
    return [[]];
  }
  throw new Error(`Unexpected query in realtime test: ${text.slice(0, 80)}`);
};

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}/api`;

test.after(() => {
  hub.closeAllClients();
  server.closeAllConnections();
  server.close();
  pool.query = realQuery;
});

const customerToken = (id = "cust-1", options) => sign({ sub: id, role: "customer" }, options);

async function ticketFor(token) {
  const res = await fetch(`${base}/events/ticket`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return { res, body: res.ok ? await res.json() : null };
}

/** Opens the SSE stream and collects parsed events. */
async function openStream(token) {
  const { body } = await ticketFor(token);
  const controller = new AbortController();
  const res = await fetch(`${base}/events/stream?ticket=${body.ticket}`, { signal: controller.signal });
  const received = [];
  let ended = false;
  const waiters = [];
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  (async () => {
    let buffer = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const evt = { event: "message", data: null };
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) evt.event = line.slice(6).trim();
            if (line.startsWith("data:")) evt.data = JSON.parse(line.slice(5));
          }
          if (evt.event === "ping") continue; // heartbeat
          received.push(evt);
          waiters.splice(0).forEach((w) => w());
        }
      }
    } catch {
      /* aborted */
    }
    ended = true;
    waiters.splice(0).forEach((w) => w());
  })();
  const waitFor = async (predicate, ms = 1500) => {
    const deadline = Date.now() + ms;
    for (;;) {
      const hit = received.find(predicate);
      if (hit) return hit;
      if (ended || Date.now() > deadline) return null;
      await new Promise((resolve) => {
        waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  };
  return { res, received, waitFor, isEnded: () => ended, close: () => controller.abort() };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("ticket endpoint needs a normal sign-in", async () => {
  const res = await fetch(`${base}/events/ticket`, { method: "POST" });
  assert.equal(res.status, 401);
});

test("stream rejects missing, forged and reused tickets", async () => {
  assert.equal((await fetch(`${base}/events/stream`)).status, 401);
  assert.equal((await fetch(`${base}/events/stream?ticket=abc`)).status, 401);

  // A ticket signed with the plain JWT secret (i.e. an ordinary access token) is not a ticket.
  const asTicket = await fetch(`${base}/events/stream?ticket=${customerToken()}`);
  assert.equal(asTicket.status, 401);

  const { body } = await ticketFor(customerToken());
  const first = await fetch(`${base}/events/stream?ticket=${body.ticket}`);
  assert.equal(first.status, 200);
  assert.match(first.headers.get("content-type"), /text\/event-stream/);
  await first.body.cancel();
  const second = await fetch(`${base}/events/stream?ticket=${body.ticket}`);
  assert.equal(second.status, 401, "a ticket can be used only once");
});

test("a ticket cannot be used as an API access token", async () => {
  const { body } = await ticketFor(customerToken());
  const res = await fetch(`${base}/bookings/mine`, { headers: { Authorization: `Bearer ${body.ticket}` } });
  assert.equal(res.status, 401);
});

test("stream sends ready, delivers scoped sync events and coalesces bursts", async () => {
  const one = await openStream(customerToken("cust-1"));
  const two = await openStream(customerToken("cust-2"));
  assert.ok(await one.waitFor((e) => e.event === "ready"), "ready event");
  assert.ok(await two.waitFor((e) => e.event === "ready"), "ready event");

  events.notifyUsers(["cust-1"], [events.TOPICS.NOTIFICATIONS]);
  events.notifyUsers(["cust-1"], [events.TOPICS.BOOKINGS]);
  const sync = await one.waitFor((e) => e.event === "sync");
  assert.ok(sync, "customer one gets a sync event");
  assert.deepEqual([...sync.data.topics].sort(), ["bookings", "notifications"]);
  await sleep(150);
  assert.equal(one.received.filter((e) => e.event === "sync").length, 1, "burst is coalesced into one event");
  assert.equal(two.received.filter((e) => e.event === "sync").length, 0, "other customers are not told");

  one.close();
  two.close();
});

test("shop events reach the shop login, the owner and live customers only", async () => {
  const shopLogin = await openStream(sign({ sub: "shop-1", role: "shop" }));
  const otherShop = await openStream(sign({ sub: "shop-2", role: "shop" }));
  const owner = await openStream(sign({ sub: "owner-1", role: "owner" }));
  const live = await openStream(customerToken("cust-1"));
  const other = await openStream(customerToken("cust-2"));
  await Promise.all([shopLogin, otherShop, owner, live, other].map((s) => s.waitFor((e) => e.event === "ready")));

  await events.notifyShop("shop-1", [events.TOPICS.BOOKINGS], { customers: true });
  assert.ok(await shopLogin.waitFor((e) => e.event === "sync"));
  assert.ok(await owner.waitFor((e) => e.event === "sync"));
  assert.ok(await live.waitFor((e) => e.event === "sync"));
  await sleep(150);
  assert.equal(otherShop.received.filter((e) => e.event === "sync").length, 0);
  assert.equal(other.received.filter((e) => e.event === "sync").length, 0);

  [shopLogin, otherShop, owner, live, other].forEach((s) => s.close());
});

test("notifyBooking tells the booking's customer and the shop", async () => {
  const customer = await openStream(customerToken("cust-1"));
  const owner = await openStream(sign({ sub: "owner-1", role: "owner" }));
  await Promise.all([customer, owner].map((s) => s.waitFor((e) => e.event === "ready")));
  await events.notifyBooking("booking-1", [events.TOPICS.BOOKINGS]);
  assert.ok(await customer.waitFor((e) => e.event === "sync"));
  assert.ok(await owner.waitFor((e) => e.event === "sync"));
  customer.close();
  owner.close();
});

test("the stream ends when the sign-in behind it expires", async () => {
  const stream = await openStream(customerToken("cust-1", { expiresIn: 1 }));
  assert.ok(await stream.waitFor((e) => e.event === "ready"));
  const bye = await stream.waitFor((e) => e.event === "bye", 2500);
  assert.ok(bye, "server announces the end of the session");
  assert.equal(bye.data.reason, "session-expired");
  await sleep(50);
  assert.equal(stream.isEnded(), true);
});

test("graceful shutdown closes open streams", async () => {
  const stream = await openStream(customerToken("cust-1"));
  await stream.waitFor((e) => e.event === "ready");
  assert.ok(hub.clientCount() >= 1);
  hub.closeAllClients("server-shutdown");
  const bye = await stream.waitFor((e) => e.event === "bye");
  assert.equal(bye.data.reason, "server-shutdown");
  await sleep(50);
  assert.equal(hub.clientCount(), 0);
});

test("API responses are not cached by default", async () => {
  const res = await fetch(`${base}/bookings/mine`);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("shop list is built once, revalidates with ETag and rebuilds after a change", async () => {
  resetShopListCache();
  shopListQueries = 0;

  const first = await fetch(`${base}/shops`);
  assert.equal(first.status, 200);
  const etag = first.headers.get("etag");
  assert.ok(etag && !etag.startsWith("W/"), "strong ETag");
  assert.equal(first.headers.get("cache-control"), "public, no-cache");
  assert.deepEqual(await first.json(), []);

  const second = await fetch(`${base}/shops`);
  assert.equal(second.status, 200);
  assert.equal(shopListQueries, 1, "second request is served from the cache");

  for (const header of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
    const res = await fetch(`${base}/shops`, { headers: { "If-None-Match": header } });
    assert.equal(res.status, 304, `If-None-Match: ${header}`);
  }
  const stale = await fetch(`${base}/shops`, { headers: { "If-None-Match": '"stale"' } });
  assert.equal(stale.status, 200);

  await events.notifyShopsChanged();
  await fetch(`${base}/shops`);
  assert.equal(shopListQueries, 2, "an invalidation forces a rebuild");
});

test("customers are told when the shop list changes", async () => {
  const customer = await openStream(customerToken("cust-1"));
  const owner = await openStream(sign({ sub: "owner-1", role: "owner" }));
  await Promise.all([customer, owner].map((s) => s.waitFor((e) => e.event === "ready")));
  await events.notifyShopsChanged();
  const sync = await customer.waitFor((e) => e.event === "sync");
  assert.deepEqual(sync.data.topics, ["shops"]);
  await sleep(150);
  assert.equal(owner.received.filter((e) => e.event === "sync").length, 0);
  customer.close();
  owner.close();
});

test("shop list cache shares one in-flight build and never keeps a build that was invalidated", async () => {
  resetShopListCache();
  let builds = 0;
  let release;
  const gate = new Promise((r) => (release = r));
  const slow = async () => {
    builds += 1;
    await gate;
    return [{ build: builds }];
  };
  const pending = Promise.all([getShopList(slow), getShopList(slow), getShopList(slow)]);
  await sleep(10);
  assert.equal(builds, 1, "concurrent requests share one build");

  resetShopListCache(); // a write happens while the build is running
  release();
  await pending;
  const fresh = await getShopList(async () => {
    builds += 1;
    return [{ build: builds }];
  });
  assert.equal(builds, 2, "the stale build was not stored");
  assert.equal(JSON.parse(fresh.body)[0].build, 2);
});
