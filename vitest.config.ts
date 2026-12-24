import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts, which builds only the web pages.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
