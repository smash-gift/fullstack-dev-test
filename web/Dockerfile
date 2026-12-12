# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f web/Dockerfile .
# (one npm lockfile lives at the root, so the context has to be the root.)

# Same pinned base as backend/Dockerfile (bump both together).
ARG NODE_IMAGE=node:22.24.0-bookworm-slim

# --- build: full install (typescript, types) and `next build` with output: 'standalone' ------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
# npm ci validates the lockfile against every workspace manifest, so backend's is needed too.
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY web/package.json web/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace web --include-workspace-root --ignore-scripts
COPY tsconfig.base.json ./
COPY web/tsconfig.json web/next.config.ts web/
COPY web/src web/src

# NEXT_PUBLIC_* values are inlined into the bundles at build time, so they are build args, not
# runtime env. None is a secret: the Firebase web key is public by design.
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL
# Opt-in that lets a production build talk to the Auth emulator (the CSP and the client refuse it
# otherwise). Only the local compose demo sets it to "true"; a real image leaves all three
# emulator-related args unset.
ARG NEXT_PUBLIC_ALLOW_AUTH_EMULATOR
ENV NEXT_PUBLIC_FIREBASE_API_KEY=${NEXT_PUBLIC_FIREBASE_API_KEY} \
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=${NEXT_PUBLIC_FIREBASE_PROJECT_ID} \
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=${NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL} \
    NEXT_PUBLIC_ALLOW_AUTH_EMULATOR=${NEXT_PUBLIC_ALLOW_AUTH_EMULATOR} \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production
RUN npm run build -w web

# --- runtime: only the traced standalone server -----------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
# The standalone bundle keeps the monorepo layout (tracing root = repo root): server.js lives in
# web/ next to its own pruned node_modules. Static assets are not traced, so they are copied in.
# Code stays root-owned and read-only to the app; the `node` user (uid 1000) ships with the image.
COPY --from=build --chown=root:root /app/web/.next/standalone ./
COPY --from=build --chown=root:root /app/web/.next/static ./web/.next/static
USER node
WORKDIR /app/web
EXPOSE 3000
# Liveness probe without curl: node is already in the image. Any HTTP answer below 500 means the
# server is up (the login page itself is the cheapest route, and needs no backend).
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/',{headers:{host:'acme.localhost'}}).then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
