import { MemoryStore, rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { logger } from "../utils/logger.js";
import {
  connectRedisClient,
  isCacheEnabled,
  redisKey,
} from "../services/redisCache.js";

let lastStoreFallbackLog = 0;
const logStoreFallback = (error, message) => {
  const now = Date.now();
  if (now - lastStoreFallbackLog < 60_000) return;
  lastStoreFallbackLog = now;
  logger.warn({ err: error }, message);
};

class RedisWithMemoryFallback {
  constructor(redisStore) {
    this.redisStore = redisStore;
    this.memoryStore = new MemoryStore();
    this.redisReady = false;
    this.lastInitAttempt = 0;
    this.localKeys = false;
  }

  async init(options) {
    this.options = options;
    await this.memoryStore.init(options);
    await this.initializeRedis();
  }

  async initializeRedis() {
    this.lastInitAttempt = Date.now();
    try {
      await this.redisStore.init(this.options);
      this.redisReady = true;
    } catch (error) {
      this.redisReady = false;
      logStoreFallback(error, "Redis rate-limit store unavailable; using in-memory limits.");
    }
  }

  async increment(key) {
    const localResult = await this.memoryStore.increment(key);
    if (!this.redisReady && Date.now() - this.lastInitAttempt >= 5000) {
      await this.initializeRedis();
    }
    if (!this.redisReady) return localResult;
    try {
      return await this.redisStore.increment(key);
    } catch (error) {
      this.redisReady = false;
      this.lastInitAttempt = Date.now();
      logStoreFallback(error, "Redis rate-limit store failed; using in-memory limits.");
      return localResult;
    }
  }

  async decrement(key) {
    await this.memoryStore.decrement(key);
    if (this.redisReady) {
      try {
        await this.redisStore.decrement(key);
      } catch (error) {
        this.redisReady = false;
        this.lastInitAttempt = Date.now();
        logStoreFallback(error, "Redis rate-limit decrement failed.");
      }
    }
  }

  async resetKey(key) {
    await this.memoryStore.resetKey(key);
    if (this.redisReady) {
      try {
        await this.redisStore.resetKey(key);
      } catch (error) {
        this.redisReady = false;
        this.lastInitAttempt = Date.now();
        logStoreFallback(error, "Redis rate-limit reset failed.");
      }
    }
  }

  async resetAll() {
    await this.memoryStore.resetAll();
    if (this.redisReady) {
      try {
        await this.redisStore.resetAll();
      } catch (error) {
        this.redisReady = false;
        this.lastInitAttempt = Date.now();
        logStoreFallback(error, "Redis rate-limit reset failed.");
      }
    }
  }

  shutdown() {
    this.memoryStore.shutdown();
    return this.redisStore.shutdown?.();
  }
}

export function createRateLimiter(options = {}) {
  const limit = options.limit ?? 300;
  const store = isCacheEnabled()
    ? new RedisWithMemoryFallback(
        new RedisStore({
          prefix: redisKey(`ratelimit:${limit}:`),
          sendCommand: async (...args) =>
            (await connectRedisClient()).sendCommand(args),
        }),
      )
    : undefined;
  return rateLimit({
    windowMs: 1 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests. Please try again later." },
    passOnStoreError: true,
    ...(store ? { store } : {}),
    ...options,
  });
}

export const apiRateLimiter = createRateLimiter();
export const authRateLimiter = createRateLimiter({ limit: 10 });
export const otpRateLimiter = createRateLimiter({ limit: 5 });
