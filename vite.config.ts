import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base: '/spindex/' — GitHub Pages serves from the repo subpath (T-01A).
// Client routing uses a hash router, so no SPA fallback is needed on Pages.
export default defineConfig({
  base: '/spindex/',
  plugins: [
    react(),
    // T-01B: installable PWA. The service worker precaches the whole app shell,
    // so the app opens with zero signal after the first visit. Data comes from
    // Firestore's own persistent cache (SPEC §4.2), not from the service worker.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Spindex',
        short_name: 'Spindex',
        description: 'What do I own? Your record collection, offline.',
        theme_color: '#14110f',
        background_color: '#14110f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/spindex/',
        scope: '/spindex/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // The Firebase SDK bundle is large; precache it anyway — offline is P0.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Cover art (Discogs / any future source). Cache-first: covers don't change.
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'covers',
              // Cross-origin covers are opaque; Chrome counts each as ~7 MB of quota,
              // and that quota is shared with Firestore's offline copy.
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    // Rules tests need a running Firestore emulator, so they run separately
    // via `npm run test:rules` (vitest.rules.config.ts).
    exclude: ['node_modules/**', 'dist/**', 'tests/rules/**'],
  },
})
