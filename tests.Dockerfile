# syntax=docker/dockerfile:1
# Build context: repository root. Image for the one-shot `tests` compose service (all dev dependencies).

FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY backend/package.json backend/
COPY web/package.json web/
RUN npm ci
COPY . .
CMD ["sh", "-c", "npm run typecheck && npm run lint && npm test"]
