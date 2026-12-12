# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f docker/emulators.Dockerfile .
# Firestore + Auth emulators for the demo-smash project. Local dev keeps using the root
# firebase.json (127.0.0.1); this image uses docker/firebase.emulators.json (0.0.0.0) because a
# loopback-bound emulator is unreachable from other containers or published ports.
# Compose: use `init: true` here. The firebase CLI (node) spawns a Java child and does not reap
# or forward signals reliably as PID 1.

# Node is copied from the pinned node image instead of a floating apt channel.
FROM node:22.24.0-bookworm-slim AS node

# Same JRE major the emulators were validated with: firebase-tools 15 works on 21; v16 wants 25.
# Tag pinned together with its digest so rebuilds are reproducible.
FROM eclipse-temurin:21-jre-noble@sha256:d8c4be3c3bfbb003cf84ce7ad32dd73533cee8f21bd8a0a1f9a38eaddcdfd443

# Keep in sync with the root package.json devDependency.
ARG FIREBASE_TOOLS_VERSION=15.39.0

# glibc of noble (2.39) is newer than bookworm's (2.36), so the node binary runs unchanged.
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && npm install -g --ignore-scripts "firebase-tools@${FIREBASE_TOOLS_VERSION}" \
 && npm cache clean --force

# Non-root: the `ubuntu` user (uid 1000) of the noble base is reused. Emulator jars are downloaded
# on first start into ~/.cache/firebase, so pre-download them at build time as that user: the
# container then starts offline and fast. No `|| true`: a failed download must fail the build.
RUN mkdir -p /app && chown ubuntu:ubuntu /app
USER ubuntu
WORKDIR /app
COPY --chown=ubuntu:ubuntu docker/firebase.emulators.json ./firebase.json
COPY --chown=ubuntu:ubuntu firestore.rules firestore.indexes.json ./
RUN firebase setup:emulators:firestore

ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
EXPOSE 8080 9099

# Healthy only when both emulators answer, so compose can use depends_on: service_healthy.
# Node is already in the image, no curl needed. 127.0.0.1 works: the emulators bind 0.0.0.0.
HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=10 \
  CMD ["node", "-e", "Promise.all(['http://127.0.0.1:8080','http://127.0.0.1:9099'].map(u=>fetch(u).then(r=>{if(!r.ok)throw 1}))).then(()=>process.exit(0),()=>process.exit(1))"]

# A `demo-` project id makes the CLI run fully offline (no login, no real project).
CMD ["firebase", "emulators:start", "--only", "firestore,auth", "--project", "demo-smash"]
