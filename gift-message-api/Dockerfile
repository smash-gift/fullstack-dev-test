# firebase-tools refuses Java below 21, which the Firestore emulator needs.
FROM node:22-bookworm-slim
COPY --from=eclipse-temurin:21-jre /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk \
    PATH="/opt/java/openjdk/bin:$PATH"

RUN mkdir /app && chown node:node /app
WORKDIR /app
USER node

# firebase-tools is a dev dependency, so the lockfile pins its version.
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
# Downloaded here, so starting the container downloads nothing.
RUN npx firebase setup:emulators:firestore \
    && npx firebase setup:emulators:ui

COPY --chown=node:node . .
RUN npm run build

# UI, hub, logging, functions, Firestore, Auth, Firestore websocket.
EXPOSE 4000 4400 4500 5001 8080 9099 9150
ENTRYPOINT ["sh", "docker-entrypoint.sh"]
