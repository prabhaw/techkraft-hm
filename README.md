# Techkraft — Concert Booking

Full-stack concert ticket booking app:

- **frontend/** — React 18 + Vite + TypeScript + Tailwind
- **backend/** — Express 5 + Prisma 7 + Zod (ESM), PostgreSQL and Redis
- **compose.yml** — runs everything (frontend, API, migrations, two databases, Redis) with one command

## Features

- **Ticket catalogue & tiers** — every concert seat belongs to a price tier: **VIP $100** (row 1), **Front Row $50** (rows 2–4), **GA $10** (rows 5+). Prices are integer US cents everywhere; a single wallet in USD serves buyers from anywhere.
- **Availability** — the seat map shows every seat with its tier and price, availability counts per tier, and the seats other users are holding.
- **Booking** — pick a day and seats, and book them (1–10 seats per request, all-or-nothing). The total is charged to the user's prepaid wallet; cancelling a ticket refunds the price paid.
- **Seat holds** — selecting seats holds them for **2 minutes** while the user checks out. Other users see held seats as unavailable and their bookings on them are refused; the hold disappears on booking, release or expiry.
- **No double-booking** — per-seat Redis locks + an `Idempotency-Key` header + a Postgres unique constraint on `(seatId, date)` make it impossible for two users to book the same seat, even under retries. See **[DOUBLE_BOOKING.md](./DOUBLE_BOOKING.md)** for how each layer works and `demo-double-booking.sh` to watch it live.
- **Shows** — one show per day, always at **8 PM**; only the day is chosen.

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

The API routes are mounted under `/v1`: `/v1/concerts`, `/v1/users`, `/v1/tickets`.

### Seeded data

The `migrate` service seeds the database on first run: two roles, five users with wallets, and 10 concerts with a tiered 10 × 6 seat matrix each (row 1 VIP, rows 2–4 Front Row, rows 5+ GA). It is idempotent, so restarts do not create duplicates. Seeded users:

| Email | Role | Wallet |
| --- | --- | --- |
| `john.doe@example.com` | admin | $500 |
| `prabhaw.soti@example.com` | user | $200 |
| `alice.walker@example.com` | user | $50 |
| `bob.miller@example.com` | user | $10 |
| `charlie.ray@example.com` | user | $2 |

Sign-in takes the email address only — the app has no password field. The wallet is what booking charges: with $2, Charlie can afford nothing but a taste of what saving up feels like.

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

## API sketch

```
GET    /v1/concerts?search=&currentActive=   list concerts
GET    /v1/concerts/:id                      one concert
POST   /v1/concerts                          create a concert (with its seat matrix)
PATCH  /v1/concerts/:id                      update a concert
DELETE /v1/concerts/:id                      delete a concert

GET    /v1/concerts/:id/seats?date=          seat catalogue: seats (tier + price),
                                             per-tier availability, heldSeatIds
POST   /v1/concerts/:id/seats/hold           hold seats for 2 minutes
DELETE /v1/concerts/:id/seats/hold           release this user's holds

POST   /v1/tickets                           book seats (Idempotency-Key header,
                                             charges the wallet, 402 on a short one)
GET    /v1/tickets/mine?email=               the user's tickets
DELETE /v1/tickets/:id?email=                cancel a ticket (refunds the wallet)

GET    /v1/users/profile?email=              profile incl. wallet balance
POST   /v1/users/register                    register (wallet starts at $0)
```

# Preventing double-booking under race conditions

This document explains, and then **demonstrates live**, how the API guarantees that two
users can never book the same seat for the same show — no matter how their requests
overlap in time.

## The four layers of defense

Correctness never depends on a single mechanism. Each layer catches the races the
previous one cannot, and the last layer is the database itself — the one place a
concurrent writer cannot get past.

### Layer 1 — Durable idempotency claim (stops retried *requests*)

Every booking must send an `Idempotency-Key` header. Before anything else happens,
the request **claims** that key by inserting a row in `IdempotencyRecord`
(`@@unique([userId, key])`). The insert is a compare-and-set: if two copies of the
same request arrive, only one wins the insert — the loser reads the winner's record
and either replays its result or waits.

- Same key + same body → the original tickets are returned (`200` +
  `X-Idempotent-Replay: true`). No second booking.
- Same key + different body → `409` key conflict. A stolen key cannot be reused.
- The claim is **durable** (Postgres, not Redis): a retry stays safe through a
  Redis loss, a failover or a restart. It is completed in the same transaction
  that inserts the tickets, so a crash can never leave sold seats without a
  record to replay.


### Layer 2 — Atomic seat locks (stops racing *users*)

Each seat+show has a Redis lock (`ticket:lock:{concertId:showtime}:seatId`). All
requested seats are acquired by a single Lua script — Redis runs it without
interleaving, so either **every** key is free and all are locked, or **nothing** is
locked and the first blocked seat is reported. That removes both the deadlock risk
of locking seats one by one and the window in which a request holds some seats
while waiting for others. A booking that finds a seat locked answers `409` fast
instead of queueing.

Redis is an optimisation, not a dependency: if it is unreachable or slow, the
booking proceeds **unlocked** and the database (layer 3) arbitrates — the response
just carries `X-Booking-Degraded: true` so the mode is observable.


### Layer 3 — The database unique constraint (the final arbiter)

`Ticket` carries `@@unique([seatId, date])`: one ticket per seat per show, enforced
by PostgreSQL itself. Nothing that reaches the database can double-book — not a
request that skipped Redis, not a lock that expired mid-request, not a bug in any
upper layer.

The booking write is one transaction with three statements:

1. a **conditional wallet charge** (`UPDATE ... WHERE walletBalance >= total`) — so
   two bookings racing for the same wallet cannot both spend it, and a short wallet
   matches nothing and rolls back;
2. one **multi-row ticket insert** (`createManyAndReturn`) — a duplicate seat aborts
   the whole statement, so booking ten seats is all-or-nothing;
3. the **claim completion** (compare-and-set on the idempotency claim).

Any failure at any point rolls back all three: either the wallet was charged and
every seat is sold, or nothing happened at all.


### Layer 4 — Two-minute seat holds (stops the *realistic* race)

The above makes double-booking impossible, but users would still get an ugly `409`
at the end of a checkout when someone else grabbed the seat seconds earlier. So the
UI holds every selected seat in Redis for 2 minutes (`ticket:hold:{concertId:show}:seatId`
→ userId, TTL 120 s). Other users see held seats as unavailable, and a booking on
another user's held seat is refused with `409` until the hold expires or is
released. Re-holding refreshes the timer; a successful booking releases the holds.
