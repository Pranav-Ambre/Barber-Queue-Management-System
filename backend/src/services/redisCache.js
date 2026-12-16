import { createClient } from "redis";
import { logger } from "../utils/logger.js";

const cacheEnabled = () => process.env.CACHE_ENABLED !== "false";
const prefix = () =>
  process.env.CACHE_PREFIX ||
  (process.env.NODE_ENV === "production" ? "bq:prod:" : "bq:dev:");

let client;
let connecting;
let lastFallbackLog = 0;

export function getRedisClient() {
  if (!client) {
    client = createClient({
      url: process.env.REDIS_URL || "redis://localhost:6379",
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 500,
        reconnectStrategy: (retries) =>
          retries < 3
            ? Math.min((retries + 1) * 250, 750)
            : new Error("Redis reconnect limit reached"),
      },
    });
    client.on("error", (error) => {
      logFallback("connection", error);
    });
  }
  return client;
}

async function connectedClient() {
  const redis = getRedisClient();
  if (!redis.isReady && redis.isOpen) {
    throw new Error("Redis is reconnecting.");
  }
  if (!redis.isOpen) {
    if (!connecting) {
      connecting = redis.connect().finally(() => {
        connecting = null;
      });
    }
    await connecting;
  }
  if (!redis.isReady) throw new Error("Redis is not ready.");
  return redis;
}

export const connectRedisClient = connectedClient;

function logFallback(operation, error) {
  const now = Date.now();
  if (now - lastFallbackLog < 60_000) return;
  lastFallbackLog = now;
  logger.warn(
    { err: error, operation },
    "Redis unavailable; falling back to MySQL or the local rate-limit store.",
  );
}

const fullKey = (key) => `${prefix()}${key}`;

function jitteredTtl(seconds) {
  const spread = Math.max(1, Math.round(seconds * 0.1));
  return Math.max(
    1,
    seconds + Math.floor(Math.random() * (spread * 2 + 1)) - spread,
  );
}

export async function cacheGet(key) {
  if (!cacheEnabled()) return null;
  try {
    const value = await (await connectedClient()).get(fullKey(key));
    return value === null ? null : JSON.parse(value);
  } catch (error) {
    logFallback("cache read", error);
    return null;
  }
}

export async function cacheSet(key, value, ttlSeconds) {
  if (!cacheEnabled()) return false;
  try {
    const redis = await connectedClient();
    await redis.set(fullKey(key), JSON.stringify(value), {
      EX: jitteredTtl(ttlSeconds),
    });
    const queueShopId = /^queue:([^:]+):/.exec(key)?.[1];
    if (queueShopId) {
      const trackedKeys = fullKey(`cache:keys:queue:${queueShopId}`);
      await redis.sAdd(trackedKeys, fullKey(key));
      await redis.expire(trackedKeys, 86_400);
    }
    return true;
  } catch (error) {
    logFallback("cache write", error);
    return false;
  }
}

export async function cacheDelete(...keys) {
  if (!cacheEnabled() || !keys.length) return false;
  try {
    await (await connectedClient()).del(keys.map(fullKey));
    return true;
  } catch (error) {
    logFallback("cache invalidation", error);
    return false;
  }
}

export async function redisCommand(operation, command) {
  if (!cacheEnabled()) return null;
  try {
    return await command(await connectedClient());
  } catch (error) {
    logFallback(operation, error);
    return null;
  }
}

export const authStateKey = (role, id) => `authstate:${role}:${id}`;
export const shopDetailKey = (shopId) => `shop:${shopId}:detail`;
export const shopRatingKey = (shopId) => `shop:${shopId}:rating`;
export const shopSchemesKey = (shopId) => `schemes:${shopId}:active`;
export const shopUnavailableKey = (shopId, date) =>
  `shop:${shopId}:unavail:${date}`;
export const shopQueueSummaryKey = () => "shops:queue-summary:v1";
export const queueSnapshotKey = (shopId, barberId, date) =>
  `queue:${shopId}:${barberId}:${date}`;

export async function invalidateAuthStates(role, ids) {
  return cacheDelete(...ids.map((id) => authStateKey(role, id)));
}

export async function invalidateShopCache(
  shopId,
  {
    listing = true,
    detail = true,
    rating = false,
    schemes = false,
    unavailability = false,
    queue = false,
  } = {},
) {
  const keys = [];
  if (listing) keys.push("shops:approved:v1");
  if (detail) keys.push(shopDetailKey(shopId));
  if (rating) keys.push(shopRatingKey(shopId));
  if (schemes) keys.push(shopSchemesKey(shopId));
  if (unavailability) keys.push(`shop:${shopId}:unavail`);
  const deleted = await cacheDelete(...keys);
  if (queue) await invalidateShopQueueCache(shopId);
  return deleted;
}

export async function invalidateQueueCache(shopId, barberId, date) {
  if (!shopId || !barberId || !date) {
    return cacheDelete(shopQueueSummaryKey());
  }
  return cacheDelete(
    queueSnapshotKey(shopId, barberId, date),
    shopQueueSummaryKey(),
  );
}

export async function invalidateShopQueueCache(shopId) {
  if (!cacheEnabled()) return false;
  try {
    const redis = await connectedClient();
    const trackedKeys = fullKey(`cache:keys:queue:${shopId}`);
    const keys = await redis.sMembers(trackedKeys);
    await redis.del([...keys, trackedKeys, fullKey(shopQueueSummaryKey())]);
    return true;
  } catch (error) {
    logFallback("queue invalidation", error);
    return false;
  }
}

export async function acquireRedisLock(key, ttlSeconds, token) {
  return redisCommand("lock acquisition", async (redis) => {
    const result = await redis.set(fullKey(key), token, {
      NX: true,
      EX: ttlSeconds,
    });
    return result === "OK";
  });
}

export async function releaseRedisLock(key, token) {
  return redisCommand("lock release", async (redis) =>
    redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      { keys: [fullKey(key)], arguments: [token] },
    ),
  );
}

export async function renewRedisLock(key, token, ttlSeconds) {
  return redisCommand("lock renewal", async (redis) =>
    redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('expire', KEYS[1], ARGV[2]) else return 0 end",
      { keys: [fullKey(key)], arguments: [token, String(ttlSeconds)] },
    ),
  );
}

export async function withWorkerLeaderLock(name, task) {
  if (!cacheEnabled()) return task();
  const key = `lock:worker:${name}`;
  const token = `${process.pid}:${Date.now()}:${Math.random()}`;
  const acquired = await acquireRedisLock(key, 30, token);
  if (acquired === false) return undefined;
  if (acquired === null) return task();

  const renewal = setInterval(() => {
    renewRedisLock(key, token, 30).then((result) => {
      if (result === 0) {
        logger.warn({ worker: name }, "Redis worker lease was lost.");
      }
    });
  }, 10_000);
  renewal.unref?.();
  try {
    return await task();
  } finally {
    clearInterval(renewal);
    await releaseRedisLock(key, token);
  }
}

export async function closeRedis() {
  if (!client) return;
  try {
    if (client.isReady) await client.quit();
    else if (client.isOpen) client.destroy();
  } catch (error) {
    logFallback("shutdown", error);
    client.destroy();
  }
  client = undefined;
  connecting = undefined;
}

export const isCacheEnabled = cacheEnabled;
export const redisKey = fullKey;
