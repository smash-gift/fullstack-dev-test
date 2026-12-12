# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f backend/Dockerfile .
# (one npm lockfile lives at the root, so the context has to be the root.)

# Pinned to a patch version (bump deliberately; digest of this tag at pin time: sha256:bb1bfa8e...).
ARG NODE_IMAGE=node:22.24.0-bookworm-slim

# --- prod-deps: runtime dependencies of the backend only ------------------------------------
# --omit=dev + --include-workspace-root=false keep root devDependencies (firebase-tools, vitest,
# testcontainers...) out of the image: firebase-tools drags a `tar` advisory and ~500MB.
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
# npm ci validates the lockfile against every workspace manifest, so web's is needed too.
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY web/package.json web/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace backend --include-workspace-root=false --omit=dev --ignore-scripts

# --- build: full install (typescript lives in root devDependencies) and compile -------------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY web/package.json web/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace backend --include-workspace-root --ignore-scripts
COPY tsconfig.base.json ./
COPY backend/tsconfig.json backend/tsconfig.build.json backend/
COPY backend/src backend/src
RUN npm run build -w backend

# --- runtime ---------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=root:root /app/node_modules ./node_modules
COPY --from=build --chown=root:root /app/backend/dist ./backend/dist
# "type": "module" in package.json is what makes node treat dist/*.js as ESM.
COPY package.json ./
COPY backend/package.json backend/
# Code is root-owned and read-only to the app; the `node` user (uid 1000) ships with the image.
USER node
WORKDIR /app/backend
EXPOSE 3001
# No tini: the app handles SIGTERM itself (graceful drain, task 6.x) and spawns no children, so
# node as PID 1 is safe. Exec-form CMD makes node PID 1 and receive signals directly.
# Compose may still add `init: true` to reap zombies at no cost.
# --enable-source-maps: tsc emits .map files, so stack traces point at the TypeScript lines.
# Liveness probe without curl: node is already in the image.
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/main.js"]
