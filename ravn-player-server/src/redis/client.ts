import Redis from 'ioredis';
import { config } from '../config';

let redisClient: Redis | null = null;
const memoryCache = new Map<string, { val: string; expiresAt: number }>();

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
      retryStrategy(times) {
        if (times > 3) {
          console.warn('⚠️ Redis unreachable, fallback to in-memory cache active.');
          return null; // Stop retrying and fallback
        }
        return Math.min(times * 100, 3000);
      },
      lazyConnect: true
    });

    redisClient.on('connect', () => {
      console.log('✅ Redis connected successfully.');
    });

    redisClient.on('error', () => {
      // Graceful silent handling when falling back to in-memory cache
    });

    // Initiate non-blocking background connection so cache.get/set actually use Redis when available
    redisClient.connect().catch(() => {
      // Fallback in-memory cache remains active automatically
    });
  }
  return redisClient;
}

// Unified Cache abstraction with seamless Redis & in-memory fallback
export const cache = {
  async set(key: string, value: string, ttlSeconds = 3600): Promise<void> {
    try {
      const client = getRedisClient();
      if (client.status === 'ready' || client.status === 'connect') {
        await client.set(key, value, 'EX', ttlSeconds);
        return;
      }
    } catch {
      // fallback
    }
    memoryCache.set(key, { val: value, expiresAt: Date.now() + ttlSeconds * 1000 });
  },

  async get(key: string): Promise<string | null> {
    try {
      const client = getRedisClient();
      if (client.status === 'ready' || client.status === 'connect') {
        return await client.get(key);
      }
    } catch {
      // fallback
    }
    const item = memoryCache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      memoryCache.delete(key);
      return null;
    }
    return item.val;
  },

  async del(key: string): Promise<void> {
    try {
      const client = getRedisClient();
      if (client.status === 'ready' || client.status === 'connect') {
        await client.del(key);
        return;
      }
    } catch {
      // fallback
    }
    memoryCache.delete(key);
  }
};
