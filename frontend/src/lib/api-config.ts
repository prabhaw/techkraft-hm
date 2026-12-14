import { env } from '@/config/env';
import type { CreateClientConfig } from '@/shared/api/client.gen';

/**
 * Runs when the generated API client is created, so every request goes to the
 * API URL from the environment without any further setup.
 */
export const createClientConfig: CreateClientConfig = (config) => ({
  ...config,
  baseUrl: env.API_URL,
});
