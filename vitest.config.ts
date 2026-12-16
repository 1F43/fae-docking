/** Runs docking component tests with a simulated browser and shared React instances. */

import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', clearMocks: true }, resolve: { dedupe: ['react', 'react-dom'] } });
