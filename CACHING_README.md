# Redis Caching Strategy: Barber Queue Management System

This document says **what to cache, what never to cache, for how long (TTL), and when to invalidate**.
It is based on the current code (Express 5 + MySQL 8, polling-based queue, no Redis at the moment).

> Rule of thumb: cache **read-heavy, rarely-changing, non-money** data. Never cache anything a
> booking, payment or capacity decision depends on.

---

## 1. Decision summary

| # | What | Endpoint / code | Cache? | Redis key | TTL | Invalidate on |
|---|------|-----------------|:------:|-----------|-----|---------------|
| 1 | Account active-status check | `middleware/auth.js` (every protected request) | YES | `authstate:{role}:{id}` | 45 s | user block/unblock, shop suspend/approve, co-owner disable |
| 2 | Approved shop listing | `GET /api/shops` (`listApproved`) | YES | `shops:approved:v1` | 90 s | shop create/update/approve/suspend, service/barber/photo change, new review |
| 3 | Live queue snapshot / wait time | queue endpoints polled by `useLiveWait` every 8-10 s | YES (short) | `queue:{shopId}:{barberId}:{date}` | 4 s | accept, decline, advance, complete, skip, no-show, closure |
| 4 | Shop detail (services, barbers, photos, hours) | shop detail endpoint | YES | `shop:{id}:detail` | 5 min | any owner edit to that shop |
| 5 | Rating aggregate (`AVG`, `COUNT`) | `shopController` review aggregate query | YES | `shop:{id}:rating` | 10 min | review created/deleted |
| 6 | Active offers / schemes (definitions only) | `GET /api/schemes/shop/:shopId` | YES | `schemes:{shopId}:active` | 5 min | scheme create/update/pause/expire |
| 7 | Service unavailability / closed dates | `GET /api/shops/:id/service-availability` | YES | `shop:{id}:unavail` | 10 min | owner saves/removes unavailability, annual schedule edit |
| 8 | Admin overview counts | `admin.overview` | YES | `admin:overview` | 45 s | none needed (short TTL) |
| 9 | Rate-limit counters | `middleware/rateLimit.js` | Redis store | managed by `rate-limit-redis` | window (60 s) | n/a |
| 10 | OTP + attempt counter | `models/authModel.js` | Redis store | `otp:{purpose}:{email}`, `otp:tries:{email}` | 5 min | on verify success or expiry |
| 11 | Duplicate-submit lock | `POST /payment-submit` | Lock only | `lock:paysubmit:{customerId}:{requestHash}` | 15 s | released after request completes |
| 12 | Worker leader lock | mail worker, scheduled-queue worker, suspension watcher | Lock only | `lock:worker:{name}` | 30 s (renewed) | released on shutdown |

---

## 2. What must NOT be cached

| Data | Why |
|------|-----|
| Queue capacity check (`validateQueueCapacity`) | Uses `SELECT ... FOR UPDATE`. A stale value causes **overbooking**. Always read from MySQL inside the transaction. |
| Booking status, payment status, refund state | Money-related. Must always be the DB truth. |
| Booking accept / decline / state-machine transitions | Writes, and they depend on the current row state. |
| Promo usage counts (`uses`, `customer_uses`) | A stale count lets a promo exceed its limit. Cache the scheme **definition**, never the usage count. |
| Per-customer lists (`/bookings/mine`, `/profile`, notifications) | User-specific, low hit ratio, high staleness risk. |
| Price quote (`POST /payment-quote`) | Depends on live offers, capacity and queue. Always computed server-side, fresh. |
| JWTs, password hashes, UPI QR / UPI IDs | Sensitive. Do not duplicate into a second store. |
| Admin lists (payments, refunds, complaints, audit logs) | Low traffic, and admins expect fresh data. |

---

## 3. Details per cached item

### 3.1 Auth state (highest request volume)
- **Problem:** every request runs `SELECT id,role,status FROM users ...` (or shops / co-owners) just to confirm the account is active.
- **Cache value:** `{ "active": true }` only. Never store tokens or hashes.
- **TTL:** 45 s.
- **Invalidate (must):** `DEL authstate:{role}:{id}` when an admin blocks a user, suspends or approves a shop, or an owner disables a co-owner. Without this, a suspended account keeps working until TTL ends.
- **Failure mode:** if Redis is down, fall back to the DB query (fail-open for availability, never fail-open on auth).

### 3.2 Approved shop listing
- Public, same response for everyone, changes rarely.
- Version the key (`v1`). When the response shape changes, bump to `v2` to bust everything.
- If you add filters (city, search, sort), use `shops:approved:v1:{sha1(queryString)}` and track keys in a Redis set `shops:approved:keys` so you can delete them together.

### 3.3 Live queue snapshot
- Cache only the **read model** shown to customers (position, status, ETA). Not the data used to accept bookings.
- TTL is deliberately tiny (4 s) because the frontend polls every 8-10 s. This collapses N simultaneous pollers into 1 DB query.
- Also `DEL` on every queue mutation so the next poll is fresh.

### 3.4 to 3.7 Shop detail, rating, schemes, unavailability
- Safe to serve slightly stale data. Prefer **invalidate-on-write plus TTL as a safety net**.
- Rating aggregate: you may also update it incrementally on review insert, but `DEL` is simpler and safer.

### 3.8 Admin overview
- 7+ `COUNT(*)` subqueries in one request. A 45 s TTL is enough, with no invalidation code.

### 3.9 Rate limiting
- Current `express-rate-limit` uses process memory, so limits reset on restart and are per-instance.
- Switch to `rate-limit-redis`. Keep existing limits: API 300/min, login 10, OTP 5.

### 3.10 OTP
- Store the **hash** (same bcrypt flow as today), with `EX 300`. Expiry is automatic, so the cleanup of `otp_codes` is no longer needed.
- Keep a separate counter for wrong attempts (`INCR`, expire with the OTP) and block after 5.

### 3.11 Duplicate-submit lock
- `SET lock:paysubmit:{customerId}:{requestHash} 1 NX EX 15`. If it fails, return the existing booking or a 409.
- The DB `request_hash` check stays as the **last line of defense**. Redis only stops double-taps early.

### 3.12 Worker leader lock
- Needed only when you run **more than one API instance**. Otherwise two instances may process the same outbox batch or queue promotion.
- Use `SET lock:worker:mail {instanceId} NX EX 30` and renew while running.

---

## 4. Key naming convention

```
{domain}:{id}:{aspect}[:{version}]
```
Examples: `shop:42:detail`, `queue:42:7:2026-12-10`, `authstate:customer:101`.
- All lowercase, `:` as separator, no spaces.
- Global prefix per environment: `bq:prod:` / `bq:dev:`.
- Version public list keys (`v1`) so a deploy can invalidate them in one step.

---

## 5. Pattern to use: cache-aside

```js
// read
const key = "bq:prod:shops:approved:v1";
const hit = await redis.get(key);
if (hit) return res.json(JSON.parse(hit));

const rows = await fetchApprovedShopsFromDb();
await redis.set(key, JSON.stringify(rows), "EX", 90);
res.json(rows);

// write (in the same controller after COMMIT, never before)
await connection.commit();
await redis.del("bq:prod:shops:approved:v1", `bq:prod:shop:${shopId}:detail`);
```

Rules:
1. **Invalidate after COMMIT**, not before, or a concurrent read can re-cache old data.
2. **Always set a TTL**, even when you also invalidate. It is the safety net for a missed `DEL`.
3. **Wrap Redis calls in try/catch**. A cache failure must never fail the request. Fall back to MySQL.
4. Add small random jitter to TTLs (for example +/- 10%) so many keys do not expire together.
5. For very hot keys (shop listing), use a short lock or `stale-while-revalidate` to avoid a cache stampede.

---

## 6. Rollout order

1. **Auth state** (#1): biggest reduction in DB queries.
2. **Shop listing** (#2) and **live queue snapshot** (#3).
3. Shop detail, rating, schemes, unavailability (#4 to #7).
4. Rate-limit store and OTP (#9, #10).
5. Locks (#11, #12) when you scale to multiple instances.

## 7. How to prove it worked

- Load test one endpoint before and after (`autocannon` or `k6`): note requests/sec, p95 latency and MySQL queries/sec.
- Track the cache **hit ratio** (`INFO stats`: `keyspace_hits / (keyspace_hits + keyspace_misses)`). Aim for above 80% on listing and queue keys.
- Add a log line when a cache read falls back to the DB because Redis was unavailable.

## 8. Config to add (`backend/.env`)

```
REDIS_URL=redis://localhost:6379
CACHE_PREFIX=bq:dev:
CACHE_ENABLED=true
```
`CACHE_ENABLED=false` should bypass every cache read and write, so you can debug without Redis.
