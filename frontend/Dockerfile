FROM node:22-alpine
WORKDIR /frontend
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0
RUN corepack enable && corepack prepare pnpm@12.29.0 --activate

# Manifests first, so dependencies stay cached until sources change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# .env must be in the build context
COPY . .
RUN pnpm run build

# Serve the bundle with `vite preview`; --host binds 0.0.0.0 so the port is
# reachable outside the container.
EXPOSE 3000
CMD ["pnpm", "run", "preview", "--host", "--port", "3000"]
