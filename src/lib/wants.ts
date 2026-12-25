import type { Format } from './records'
import { matchKey } from './records'
import type { Pressing } from './releaseLookup'
import { sameAlbum } from './shelf'

/** ADR-057: something to look for in shops. Stored at accounts/{id}/wishlist. */
export interface WantInput {
  artist: string
  title: string
  year: number | null
  /** Null means any format will do. */
  format: Format | null
  coverUrl: string | null
  label: string | null
  catalogNo: string | null
  /** Set when one exact pressing is wanted. */
  discogsReleaseId: string | null
  discogsMasterId: string | null
  variant: string | null
  addedBy: string | null
}
export interface Want extends WantInput {
  id: string
}

const clip = (s: string | null | undefined, max: number) => s?.trim().slice(0, max) || null

export function wantFromPressing(p: Pressing, addedBy: string | null): WantInput {
  return {
    artist: p.artist.slice(0, 200),
    title: p.title.slice(0, 200),
    year: p.pressYear ?? p.year,
    format: p.format,
    coverUrl: p.coverUrl && /^https:\/\/.{1,2000}$/.test(p.coverUrl) ? p.coverUrl : null,
    label: clip(p.label, 300),
    catalogNo: clip(p.catalogNo, 100),
    discogsReleaseId: p.discogsId ? String(p.discogsId) : null,
    discogsMasterId: p.masterId ? String(p.masterId) : null,
    variant: clip(p.variant, 200),
    addedBy,
  }
}

/** An album by name: any pressing, any format. */
export const wantAlbum = (artist: string, title: string, addedBy: string | null): WantInput => ({
  artist: artist.slice(0, 200),
  title: title.slice(0, 200),
  year: null,
  format: null,
  coverUrl: null,
  label: null,
  catalogNo: null,
  discogsReleaseId: null,
  discogsMasterId: null,
  variant: null,
  addedBy,
})

/** The same wish already on the list: the same pressing, or the same album by name. */
export function findWant(wants: readonly Want[], w: WantInput): Want | undefined {
  return wants.find((x) =>
    x.discogsReleaseId || w.discogsReleaseId
      ? x.discogsReleaseId === w.discogsReleaseId
      : matchKey(x.artist) === matchKey(w.artist) && sameAlbum(x, w),
  )
}

/** Wishes a newly added record fulfils. A wish for a particular pressing waits for that one. */
export function fulfilled(
  wants: readonly Want[],
  added: { artist: string; title: string; discogsReleaseId?: string | null },
): Want[] {
  return wants.filter((w) =>
    w.discogsReleaseId ? w.discogsReleaseId === added.discogsReleaseId : sameAlbum(w, added),
  )
}
