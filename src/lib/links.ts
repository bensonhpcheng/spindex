/** Opens the add form with the album's name filled in. */
export const addUrl = (artist: string, title: string) =>
  `/record/new?${new URLSearchParams({ artist, title })}`

/**
 * Opens the add form and looks this barcode, catalog number or Discogs link up
 * straight away. A name fills the form in case the lookup can't.
 */
export const addByCodeUrl = (code: string, name?: { artist: string; title: string }) =>
  `/record/new?${new URLSearchParams({ code, ...(name && { artist: name.artist, title: name.title }) })}`

/** Opens the album search with what was already typed. */
export const addSearchUrl = (term: string) =>
  `/record/new?${new URLSearchParams({ mode: 'search', q: term })}`
