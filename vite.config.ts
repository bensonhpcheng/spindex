import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// base: '/spindex/' — GitHub Pages serves from the repo subpath (T-01A).
// Client routing uses a hash router, so no SPA fallback is needed on Pages.
export default defineConfig({
  base: '/spindex/',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    // Rules tests need a running Firestore emulator, so they run separately
    // via `npm run test:rules` (vitest.rules.config.ts).
    exclude: ['node_modules/**', 'dist/**', 'tests/rules/**'],
  },
})
