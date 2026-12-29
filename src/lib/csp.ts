/**
 * Production Content-Security-Policy. GitHub Pages cannot set response headers,
 * so the built index.html carries this as a meta tag. It does not stop a
 * malicious extension from reading localStorage, but it raises the cost of a
 * future XSS turning the Discogs token into an exfiltrated secret.
 *
 * Follow-up: a read-only Discogs proxy would keep the personal token off the
 * device entirely (the older Worker design).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval' https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  // Covers can be any https URL the owner pastes, so img-src cannot be an allowlist.
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src https://accounts.google.com https://*.firebaseapp.com https://*.google.com",
  [
    "connect-src 'self'",
    'https://api.discogs.com',
    'https://*.googleapis.com',
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://*.firebaseio.com',
    'wss://*.firebaseio.com',
    'wss://*.googleapis.com',
    'wss://firestore.googleapis.com',
    'https://musicbrainz.org',
    'https://itunes.apple.com',
    'https://accounts.spotify.com',
    'https://api.spotify.com',
    'https://coverartarchive.org',
    'https://*.archive.org',
  ].join(' '),
].join('; ')
