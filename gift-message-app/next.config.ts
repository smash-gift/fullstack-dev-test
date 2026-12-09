import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The Docker image runs .next/standalone, with no node_modules to install.
  output: 'standalone',
  // The rules for agents live in the root AGENTS.md: `next dev` must not write one here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
