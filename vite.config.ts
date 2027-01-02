import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { CONTENT_SECURITY_POLICY } from './src/lib/csp'

/** Shown in Settings so two devices can be compared ("is this one up to date?"). */
const version = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'dev'
  }
})()

// base: '/spindex/' — GitHub Pages serves from the repo subpath (T-01A).
// Client routing uses a hash router, so no SPA fallback is needed on Pages.
export default defineConfig({
  base: '/spindex/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    {
      name: 'csp-meta',
      transformIndexHtml(html, ctx) {
        if (ctx.server) return html
        return html.replace(
          '<head>',
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
        )
      },
    },
    {
      // The published version, for Settings → "Check for update" to compare with.
      // JSON is not in globPatterns below, so the offline copy never answers for it.
      name: 'version-file',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ version }),
        })
      },
    },
    // T-01B: installable PWA. The service worker precaches the whole app shell,
    // so the app opens with zero signal after the first visit. Data comes from
    // Firestore's own persistent cache (SPEC §4.2), not from the service worker.
    VitePWA({
      // Not autoUpdate: src/lib/pwa.ts picks the moment, so a form is never cut off (ADR-064).
      registerType: 'prompt',
      // Registered in src/lib/pwa.ts, which also checks for updates whenever the
      // app comes back to the foreground (an iPhone Home Screen app rarely reloads).
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Spindex',
        short_name: 'Spindex',
        description: 'What do I own? Your record collection, offline.',
        theme_color: '#100e0c',
        background_color: '#100e0c',
        display: 'standalone',
        // ADR-073: the station's iPhone lies on its side.
        orientation: 'any',
        start_url: '/spindex/',
        scope: '/spindex/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        importScripts: ['sw-takeover.js'],
        // wasm: the barcode reader, so scanning never waits on a download (ADR-074).
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,wasm}'],
        globIgnores: ['sw-takeover.js'],
        // The Firebase SDK bundle is large; precache it anyway — offline is P0.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Cover art (Discogs / any future source). Cache-first: covers don't change.
            // Not Spotify's: their terms don't allow keeping it (ADR-059).
            urlPattern: ({ request, url }) =>
              request.destination === 'image' &&
              // Photos looked at while choosing a pressing would push real covers out (ADR-075).
              request.referrerPolicy !== 'no-referrer' &&
              !/(^|\.)(scdn\.co|spotifycdn\.com)$/.test(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'covers',
              // Cross-origin covers are opaque; Chrome counts each as ~7 MB of quota,
              // and that quota is shared with Firestore's offline copy.
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 90,
                purgeOnQuotaError: true,
              },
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
