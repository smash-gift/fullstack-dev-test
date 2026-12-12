// Stand-in for the `server-only` package in unit tests: the real one throws unless it is resolved
// under the `react-server` condition, which only the Next.js build sets. See vitest.config.ts.
export {};
