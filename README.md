# Techkraft — Movie Booking

Full-stack movie ticket booking app:

- **frontend/** — React 18 + Vite + TypeScript + Tailwind
- **backend/** — Express 5 + Prisma 7 + Zod (ESM), PostgreSQL and Redis
- **compose.yml** — runs everything (frontend, API, migrations, two databases, Redis) with one command

## Requirements

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Docker Engine with Compose v2)
- For running the apps outside Docker: Node.js 22 and pnpm 12.29.0 (`corepack enable`)

## Quick start

### 1. Create the environment files

Each folder has a `.env.example` template. Copy it to `.env` (which is git-ignored) and adjust if needed:

```sh
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

The defaults work as they are for a local Docker run.

### 2. Start everything

Run from the repository root:

```sh
docker compose up -d --build
```

The first run builds three images (frontend, api, migrate) and takes a few minutes. Startup order is handled by Compose:

1. `db`, `db_shadow` and `redis` start and pass their health checks.
2. `migrate` applies the Prisma migrations and seeds the database, then exits. Seeing it as `exited` in `docker compose ps` is expected.
3. `api` starts once `migrate` has finished.
4. `frontend` starts once `api` is healthy.

### 3. Open the app

| What | URL |
| --- | --- |
| Frontend | <http://localhost:3000> |
| Backend API | <http://localhost:4000> |
| API health check | <http://localhost:4000/heartbeat> |

The API routes are mounted under `/v1`: `/v1/movies`, `/v1/users`, `/v1/tickets`.

### Seeded data

The `migrate` service seeds the database on first run: two roles, two users, and 10 movies with a 10 × 6 seat matrix each. It is idempotent, so restarts do not create duplicates. Seeded users:

| Email | Role |
| --- | --- |
| `john.doe@example.com` | admin |
| `prabhaw.soti@example.com` | user |

Sign-in takes the email address only — the app has no password field.

## Environment files

### Root `.env`

Read by Docker Compose to fill every `${VAR}` in `compose.yml`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_PORT` | `4000` | Host port for the API |
| `PORT` | `4000` | Port the API listens on inside the container |
| `FRONTEND_PORT` | `3000` | Not used at the moment — `compose.yml` publishes the frontend as `3000:3000` |
| `DB_PORT` | `5433` | Host port for PostgreSQL (container port is 5432) |
| `REDIS_PORT` | `6380` | Host port for Redis (container port is 6379) |
| `POSTGRES_USER` | `postgres` | Database user |
| `POSTGRES_PASSWORD` | `postgres` | Database password |
| `POSTGRES_DB` | `techkraft` | Main database |
| `POSTGRES_SHADOW_DB` | `techkraft_shadow` | Shadow database used by Prisma |
| `WHITE_LIST_URLS` | `http://localhost:8080,http://localhost:3000,http://localhost:5173,http://localhost:4000` | CORS allowlist; must contain the origin the browser uses for the frontend |

### `backend/.env`

Injected into the `api` and `migrate` containers.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | Port the API listens on |
| `NODE_ENV` | `development` | `development`, `production` or `test` |
| `LOG_LEVEL` | `debug` | Pino log level |
| `WHITE_LIST_URLS` | `http://localhost:3000,http://localhost:4000,http://localhost:5173` | CORS allowlist |
| `DATABASE_URL` | `postgresql://postgres:postgres@db:5432/techkraft` | PostgreSQL connection string |
| `SHADOW_DATABASE_URL` | `postgresql://postgres:postgres@db:5432/techkraft_shadow` | Shadow database connection string |
| `REDIS_URL` | `redis://redis:6379` | Redis connection string |

Inside Compose, `compose.yml` overrides these values: the `api` container gets `PORT`, `DATABASE_URL`, `SHADOW_DATABASE_URL`, `REDIS_URL` and `WHITE_LIST_URLS`, and the `migrate` container gets the two database URLs. The containers therefore always talk to the `db`, `db_shadow` and `redis` services regardless of what this file says.

### `frontend/.env`

Read by Vite **at build time** — `VITE_APP_*` values are inlined into the JavaScript bundle and cannot change at runtime.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_APP_API_URL` | `http://localhost:4000` | Base URL the browser calls |
| `VITE_APP_ENABLE_API_MOCKING` | `true` | Enables the MSW mock API |

After changing this file, rebuild the frontend image:

```sh
docker compose up -d --build frontend
```

## Running without Docker

You need PostgreSQL and Redis. If the Compose ones are already running, they are published on `localhost:5433` and `localhost:6380`.

### Backend

```sh
cd backend
pnpm install      # runs `prisma generate`, which needs DATABASE_URL in backend/.env
pnpm run dev      # http://localhost:4000
```

For a non-Docker run, point `backend/.env` at the host ports instead of the container hostnames:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/techkraft"
SHADOW_DATABASE_URL="postgresql://postgres:postgres@localhost:5433/techkraft_shadow"
REDIS_URL="redis://localhost:6380"
```

Other backend scripts: `pnpm test`, `pnpm run lint`, `pnpm run typecheck`, `pnpm run build`, `pnpm run db:migrate` (apply migrations and seed).

### Frontend

```sh
cd frontend
pnpm install      # outside a git checkout use: HUSKY=0 pnpm install
pnpm run dev      # http://localhost:3000
```

The dev server calls `VITE_APP_API_URL` directly, so the backend must be running and `WHITE_LIST_URLS` must include `http://localhost:3000`.

Other frontend scripts: `pnpm test`, `pnpm run lint`, `pnpm run check-types`, `pnpm run build`.

