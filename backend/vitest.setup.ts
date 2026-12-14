// Ensures env-config's schema validation passes in any test run (local or CI) without
// requiring a real .env file, since some spec files import modules that transitively
// load `src/config/env-config.ts`.
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/test_db';
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

process.env.WHITE_LIST_URLS = process.env.WHITE_LIST_URLS || 'https://example.com';
