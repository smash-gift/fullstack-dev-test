# syntax=docker/dockerfile:1
# Build context: repository root. Slim image with only Chromium: both Playwright projects use it.

FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY web/package.json web/
RUN npm ci -w web --include-workspace-root
# The browser build follows the installed @playwright/test version.
RUN npx playwright install --with-deps chromium
COPY tsconfig.base.json ./
COPY web/tsconfig.json web/playwright.config.ts web/
COPY web/e2e/ web/e2e/
CMD ["npm", "run", "test:e2e"]
