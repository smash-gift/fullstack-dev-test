# syntax=docker/dockerfile:1
# Build context: repository root. Image for the one-shot `tests` compose service (all dev dependencies).

FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY backend/package.json backend/
COPY web/package.json web/
RUN npm ci
# Explicit paths only: nothing else from the repository root goes into the image.
# SPEC.md is read by the prompt test.
COPY tsconfig.base.json eslint.config.js vitest.config.ts .prettierrc SPEC.md ./
COPY scripts/ scripts/
COPY contracts/ contracts/
COPY backend/ backend/
COPY web/ web/
CMD ["sh", "-c", "npm run typecheck && npm run lint && npm test"]
