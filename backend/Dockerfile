# syntax=docker/dockerfile:1
# Build context: repository root.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY backend/package.json backend/
RUN npm ci -w @gift/contracts -w backend --include-workspace-root

FROM deps AS build
COPY tsconfig.base.json ./
COPY contracts/ contracts/
COPY backend/ backend/
RUN npm run build -w @gift/contracts && npm run build -w backend

FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY backend/package.json backend/
RUN npm ci -w @gift/contracts -w backend --omit=dev \
  && mkdir -p contracts/node_modules backend/node_modules

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/package.json ./package.json
COPY --from=prod-deps --chown=node:node /app/contracts/node_modules ./contracts/node_modules
COPY --from=prod-deps --chown=node:node /app/backend/node_modules ./backend/node_modules
COPY --from=build --chown=node:node /app/contracts/package.json ./contracts/package.json
COPY --from=build --chown=node:node /app/contracts/dist ./contracts/dist
COPY --from=build --chown=node:node /app/backend/package.json ./backend/package.json
COPY --from=build --chown=node:node /app/backend/dist ./backend/dist
USER node
WORKDIR /app/backend
EXPOSE 4000
CMD ["node", "dist/main.js"]
