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
  },
})
