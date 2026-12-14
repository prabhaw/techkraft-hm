import { Redis, RedisOptions } from 'ioredis';

import { TICKET_BOOKING } from '../constants/config.constants.js';
import { env } from './env-config.js';

/**
 * Redis client configuration
 *
 * Built once from the validated environment. `REDIS_URL` carries the host,
 * port and (optionally) credentials in a single `redis://` URL, e.g.
 *   redis://localhost:6379
 *   redis://:password@redis:6379
 */
const buildRedisOptions = (): RedisOptions => {
  const options: RedisOptions = {
    // Cap the number of retries per request so a request cannot hang forever
    // when Redis is unavailable.
    maxRetriesPerRequest: 3,
    // Reconnect with exponential backoff (100ms → 1s by default).
    retryStrategy: times => Math.min(times * 100, 1000),
    // Hard deadline for a single command. Seat locks are tiny operations, so
    // anything slower means Redis is unhealthy: the command rejects and the
    // booking carries on without locks (the database constraint still
    // guarantees correctness) instead of inheriting Redis's failure latency.
    commandTimeout: TICKET_BOOKING.REDIS_COMMAND_TIMEOUT_MS,
  };

  // A password may be supplied either inside REDIS_URL or as a separate
  // REDIS_PASSWORD env var.
  if (env.REDIS_PASSWORD) {
    options.password = env.REDIS_PASSWORD;
  }

  return options;
};

/**
 * Redis service
 *
 * Wraps a single shared ioredis client. Mirrors `PrismaService`: a singleton
 * with a `getInstance()` accessor, exposed through `client`.
 *
 * A single client is used on purpose — ioredis multiplexes every command over
 * one connection, so a shared instance is both correct and more efficient than
 * one client per caller.
 */
export class RedisService {
  private static instance: RedisService | null = null;
  private redisClient: Redis;

  private constructor() {
    this.redisClient = new Redis(env.REDIS_URL, buildRedisOptions());
  }

  // Singleton instance
  public static getInstance(): RedisService {
    if (!this.instance) {
      this.instance = new RedisService();
    }
    return this.instance;
  }

  // Provide access to the Redis client
  public get client(): Redis {
    return this.redisClient;
  }

  // Disconnect the Redis client
  public async disconnect(): Promise<void> {
    await this.redisClient.quit();
  }
}
