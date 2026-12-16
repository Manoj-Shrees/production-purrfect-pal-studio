"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cache = void 0;
exports.getRedisClient = getRedisClient;
const ioredis_1 = __importDefault(require("ioredis"));
const config_1 = require("../config");
let redisClient = null;
const memoryCache = new Map();
function getRedisClient() {
    if (!redisClient) {
        redisClient = new ioredis_1.default({
            host: config_1.config.redis.host,
            port: config_1.config.redis.port,
            password: config_1.config.redis.password,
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
exports.cache = {
    async set(key, value, ttlSeconds = 3600) {
        try {
            const client = getRedisClient();
            if (client.status === 'ready' || client.status === 'connect') {
                await client.set(key, value, 'EX', ttlSeconds);
                return;
            }
        }
        catch {
            // fallback
        }
        memoryCache.set(key, { val: value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
    async get(key) {
        try {
            const client = getRedisClient();
            if (client.status === 'ready' || client.status === 'connect') {
                return await client.get(key);
            }
        }
        catch {
            // fallback
        }
        const item = memoryCache.get(key);
        if (!item)
            return null;
        if (Date.now() > item.expiresAt) {
            memoryCache.delete(key);
            return null;
        }
        return item.val;
    },
    async del(key) {
        try {
            const client = getRedisClient();
            if (client.status === 'ready' || client.status === 'connect') {
                await client.del(key);
                return;
            }
        }
        catch {
            // fallback
        }
        memoryCache.delete(key);
    }
};
