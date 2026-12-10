import path from "node:path";

import type { NextConfig } from "next";

// End-to-end tests build into their own folder, so they can run next to `npm run dev`,
// and serve with `next start`, which needs a regular (not standalone) build.
const isE2e = process.env.NEXT_E2E === "1";

const nextConfig: NextConfig = {
  distDir: isE2e ? ".next-e2e" : ".next",
  cacheComponents: true,
  partialPrefetching: true,
  // Self-contained server for the Docker image; traced from the monorepo root so hoisted
  // workspace dependencies are included.
  output: isE2e ? undefined : "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, ".."),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
