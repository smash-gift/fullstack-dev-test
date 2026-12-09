import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Outside Next's react-server build the package only throws.
      'server-only': fileURLToPath(
        new URL('./node_modules/server-only/empty.js', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    // Playwright runs these against the compose stack.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    mockReset: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
