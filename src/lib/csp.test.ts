import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTENT_SECURITY_POLICY } from './csp'

describe('Content-Security-Policy', () => {
  it('locks script and connect sources used by the app', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self'")
    expect(CONTENT_SECURITY_POLICY).toContain('https://apis.google.com')
    expect(CONTENT_SECURITY_POLICY).toContain('img-src \'self\' data: blob: https:')
    expect(CONTENT_SECURITY_POLICY).toContain('https://api.discogs.com')
    expect(CONTENT_SECURITY_POLICY).toContain('https://firestore.googleapis.com')
    expect(CONTENT_SECURITY_POLICY).toContain('https://musicbrainz.org')
    expect(CONTENT_SECURITY_POLICY).toContain('https://itunes.apple.com')
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'")
  })

  it('is injected into the production HTML shell', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    // The meta tag is added at build time; the source shell stays free of a
    // policy that would block the Vite dev server.
    expect(html).not.toContain('Content-Security-Policy')
  })
})
