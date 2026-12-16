import crypto from "node:crypto";

/**
 * Cache for GET /api/shops (the public list of approved shops).
 *
 * Building that list takes ~10 queries (shops, photos, services, barbers, review
 * aggregates, closures) and the response is identical for every visitor, so it is
 * built once and shared:
 *
 *  - It is dropped the moment anything that feeds it changes (see realtimeEvents.notifyShopsChanged).
 *  - A short TTL is the safety net for time-based data (a closure starting or ending) and for any
 *    writer that forgot to invalidate.
 *  - Concurrent requests share one in-flight build instead of each running the queries.
 *  - The stored body is paired with a strong ETag, so browsers that already hold the current
 *    version get a 304 without the body being serialised again.
 */

const TTL_MS = Math.max(
  1000,
  Number(process.env.SHOP_LIST_CACHE_TTL_MS || 30_000),
);

let version = 0; // bumped on every invalidation
let entry = null; // { body, etag, builtAt, version }
let inflight = null; // { promise, version }

export function invalidateShopList() {
  version += 1;
  entry = null;
}

export async function getShopList(build) {
  const now = Date.now();
  if (entry && entry.version === version && now - entry.builtAt < TTL_MS)
    return entry;

  // Only join a build that started after the latest invalidation, otherwise it may hold stale rows.
  if (inflight && inflight.version === version) return inflight.promise;

  const startedAt = version;
  const promise = (async () => {
    const body = JSON.stringify(await build());
    const built = {
      body,
      etag: `"${crypto.createHash("sha256").update(body).digest("hex").slice(0, 32)}"`,
      builtAt: Date.now(),
      version: startedAt,
    };
    if (startedAt === version) entry = built; // an invalidation during the build wins
    return built;
  })().finally(() => {
    if (inflight?.promise === promise) inflight = null;
  });
  inflight = { promise, version: startedAt };
  return promise;
}

/** Test helper. */
export function resetShopListCache() {
  version += 1;
  entry = null;
  inflight = null;
}
