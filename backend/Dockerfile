FROM node:22-alpine AS base
WORKDIR /app

# pnpm via Corepack — the version comes from the `packageManager` field in
# package.json, so it stays in sync with the lockfile.
RUN corepack enable && apk add --no-cache openssl

# Manifests first, so the dependency layer is cached until sources change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# `prisma generate` (the postinstall hook) needs the schema and a syntactically
# valid DATABASE_URL — it never connects to a database.
COPY prisma ./prisma
COPY prisma.config.ts ./
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/sampleonly
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build:only

# ---------- Runtime image ----------
# Dev dependencies are dropped here. `--ignore-scripts` is required: prune
# re-runs the `postinstall` hook, but the Prisma CLI (a devDependency) has
# just been pruned away, so it would fail.
FROM base AS app
RUN pnpm prune --prod --ignore-scripts
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "dist/server.js"]

# ---------- Migration image ----------
# Keeps the Prisma CLI (a devDependency) so it can apply migrations and seed.
FROM base AS migration
ENTRYPOINT []
CMD ["pnpm", "run", "db:migrate"]
