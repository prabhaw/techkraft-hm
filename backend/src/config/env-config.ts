import dotenv from 'dotenv';
import fs from 'fs';

import { envSchema, EnvVars } from './env-schema.js';

// NOTE: this module intentionally uses `console` rather than the Pino logger — it runs
// before env vars (including LOG_LEVEL/NODE_ENV, which the logger itself is configured
// from) have been loaded and validated, so a structured logger isn't available yet.

// Determine which .env file to load.
//
// Precedence: explicit `ENV_FILE` → `.env.<NODE_ENV>` → plain `.env`.
//
// `ENV_FILE` is explicit and therefore wins outright rather than falling through —
// it is used by Docker/CI, where the environment is supplied by compose and a stray
// `.env.<NODE_ENV>` or `.env` on disk must not win.
//
// `NODE_ENV` is read from the real process environment here because dotenv has not
// run yet at this point in module evaluation.
// eslint-disable-next-line node/no-process-env
const explicitEnvFile = process.env.ENV_FILE;
// eslint-disable-next-line node/no-process-env
const nodeEnv = process.env.NODE_ENV || 'dev';

const envCandidates = explicitEnvFile ? [explicitEnvFile] : [`.env.${nodeEnv}`, '.env'];

const envFile = envCandidates.find(candidate => fs.existsSync(candidate));

// Keys actually declared in the .env file itself, so the "unused variable" check
// below never has to guess at which OS/shell env vars to ignore.
let declaredEnvKeys: string[] = [];

if (envFile) {
  const fileContents = fs.readFileSync(envFile);
  declaredEnvKeys = Object.keys(dotenv.parse(fileContents));
  dotenv.config({ path: envFile });
  // eslint-disable-next-line node/no-process-env
  console.log(`✅ Loaded environment: ${envFile}\nNODE_ENV: ${process.env.NODE_ENV}`);
} else {
  console.warn(
    `⚠️ Warning: No environment file found (looked for: ${envCandidates.join(', ')}). Using defaults.`,
  );
}

// eslint-disable-next-line node/no-process-env
const parsedEnv = envSchema.safeParse(process.env);
// eslint-disable-next-line node/no-process-env
const NODE_ENV = process.env.NODE_ENV || 'development';

if (!parsedEnv.success) {
  const formattedErrors = parsedEnv.error.format();
  const missingKeys = Object.keys(formattedErrors).filter(key => key !== '_errors');

  console.error(
    `❌ Missing/invalid environment variables in "${NODE_ENV}" .env file:\n${missingKeys.join(', ')}`,
  );
  process.exit(1); // Stop execution if required env variables are missing
}

export const env: EnvVars = parsedEnv.data;
