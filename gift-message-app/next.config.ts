import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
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
