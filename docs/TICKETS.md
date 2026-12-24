# Spindex — Implementation Tickets

**Repo:** https://github.com/bensonhpcheng/spindex — created, MIT licensed, awaiting scaffold (T-01A)
**Source spec:** SPEC.md v2.0
**Setup instructions:** see `docs/SETUP.md` for every manual console step and CLI command

**Naming rationale:** `spindex` (spindle + index) is free on npm and effectively collision-free on GitHub and in search. It avoids the `crate` / Rust-package ambiguity that made earlier candidates unsearchable, and "index" points at the core job: knowing what you own. "Spin" is format-neutral, so the name survives the CD/cassette expansion in ADR-004.

**Dependency graph**
```
T-01A ─┬─ T-01B
       ├─ T-02 ─── T-03 ─┬─ T-04
       │                 ├─ T-05
       │                 ├─ T-09
       │                 ├─ T-16 ✅
       │                 ├─ T-19 ──┐
       │       T-17 ─── T-18 ──────┴─ T-20
       └─ T-06 ─── T-07 ─┬─ T-08
                         ├─ T-13
                         └─ T-15
```

**Milestone 1 — usable app, no external APIs:** T-01A, T-01B, T-02 → T-05. Ship this before touching T-06.
**Milestone 2 — Discogs:** T-06 → T-08, T-09, T-13, T-15.
**Milestone 3 — Spotify, household only** (ADR-035–037): T-16 ✅, T-17 → T-18, T-19, then T-20. The original Milestone 3 tickets stay withdrawn — see the end of this file.


## Build order (revised 2026-12-13, single user — ADR-039, 040, 041)

Ordered by personal value, not by original milestone. ✅ = done.

| # | Ticket | Job it serves | Status / why | Needs from you |
|---|---|---|---|---|
| ✅ | T-01A, T-02, T-03, T-16 | Track records, presentation | Done | — |
| ✅ | **T-01B** PWA install + offline shell | Do I own this? | Done: installable, opens with no signal after the first visit | — |
| ✅ | **T-05** Instant "Do I own this?" + duplicate warning + offline banner | Do I own this? | Done, except the real-cache benchmark (needs your real collection) | — |
| ✅ | **T-22** Import from Google Sheet | Getting records in | Done (ADR-040) | Download the sheet as CSV and import it |
| ✅ | **T-21** Find covers + add by search (keyless) | Presentation, getting records in | Done: iTunes catalogue, MusicBrainz fallback | — |
| ✅ | **T-23** No sign-in screen (ADR-042) | Everything | Done: silent sign-in, optional Google backup | Enable Anonymous sign-in in Firebase (SETUP §2.2 step 6) |
| ✅ | **T-19** Spotify export import | What to buy next | Done (ADR-043): zip as-is, albums via liked songs | Optional: request Extended streaming history for full album detail |
| ✅ | **T-20** Listening page: on repeat / saved on Spotify / shelf by plays / top artists | What to buy next, rediscover | Done; top picks also on Home | — |
| 1 | T-04 condition, T-09 wishlist | Buying | Condition already imports from the sheet; the legend comes here | — |
| 2 | T-06 → T-08, T-13, T-15 Discogs | What is it worth? | Optional. Only for prices and pressings | Discogs + Cloudflare accounts |
| ✕ | ~~T-17, T-18~~ Spotify login | — | Withdrawn (ADR-041) | — |

The milestone groupings below are kept for history; this table is the order to build in.

---

## T-01A · App scaffold

**Blocks:** everything. **Depends on:** nothing.
**Repo:** https://github.com/bensonhpcheng/spindex — **already created** (public, MIT, 1 commit, LICENSE only)

Split from the original T-01 so that a stall in PWA or deploy plumbing cannot block T-02. This ticket ends with a working local app and a green test run — nothing more.

**Already done**
- [x] Repo created and public
- [x] MIT LICENSE committed

**Scope**
- `README.md` — what Spindex is, the zero-cost constraint, links to `docs/SPEC.md`
- Commit `docs/SPEC.md`, `docs/CONTEXT.md`, `docs/TICKETS.md`, `docs/SETUP.md`
- Repo description + topics (`vinyl`, `pwa`, `discogs`, `firebase`, `record-collection`)
- Vite + React + TypeScript, `base: '/spindex/'`
- Vitest + React Testing Library, one smoke test
- `.env.example` documenting every key; `.gitignore` excluding `.env`
- Client-side routing with a hash router (see context notes)

**Acceptance criteria**
- [ ] `npm run dev` serves the app locally
- [ ] `npm run build` succeeds; `npm test` passes
- [ ] No secrets committed; `.env` is gitignored
- [ ] Deep-linking to a client route and refreshing does not 404 locally

**Context notes:** Pages serves from the `/spindex/` subpath — set Vite `base: '/spindex/'` **and** use a hash router, or copy `index.html` to `404.html`. Choose the hash router: it is one line and immune to the Pages SPA-fallback problem. Since the repo already has a commit, scaffold locally and merge rather than `git init` over it.

---

## T-01B · PWA shell and Pages deployment

**Depends on:** T-01A. **Blocks:** nothing — T-02 can proceed in parallel.

**Scope**
- PWA manifest (name "Spindex", icons 192/512, `display: standalone`)
- Service worker caching the app shell and cover art
- GitHub Actions deploying to Pages on push to `main`
- Enable Pages → GitHub Actions in repo settings (see SETUP.md §3)
- Footer carrying the Discogs trademark notice (see T-15) — placed here because the footer is app-shell furniture

**Acceptance criteria**
- [x] Push to `main` publishes **https://bensonhpcheng.github.io/spindex/**
- [x] Deep-linking to a client route and refreshing does not 404 on Pages
- [x] Installable as a PWA on mobile (manifest, icons incl. maskable, service worker via vite-plugin-pwa)
- [x] App shell loads with the network disabled after first visit (verified with a production build)
- [x] Trademark notice renders in the footer

---

## T-02 · Auth and account/member bootstrap

**Depends on:** T-01A. **Blocks:** T-03.

Sign-in, account creation, and household members as named labels.

**Scope**
- Firebase project; Auth with **Google + email/password only** (SETUP.md §2)
- Firestore: `accounts/{accountId}` with `members/{memberId}` subcollection
- First sign-in creates an account and one member named from the auth profile
- Members screen: add, rename, assign colour, delete (blocked if member owns records)
- Security rules scoping all reads/writes to the caller's `accountId`
- Auth state persists across reloads

**Acceptance criteria**
- [ ] New user signs in and lands with exactly one account and one member
- [ ] Members can be added, renamed, recoloured
- [ ] Deleting a member that owns records is rejected with a clear message
- [ ] Rules tests prove account A cannot read or write account B's data
- [ ] Phone auth is **not** enabled anywhere

**Context notes:** Members have a nullable `authUid` reserved for the future login upgrade — do not use it in v1. **Phone auth bills money; email + Google only.**

---

## T-03 · Manual record entry and collection browse

**Depends on:** T-02. **Blocks:** T-04, T-05, T-09.

The core vertical slice. After this the app is genuinely useful with zero external APIs.

**Scope**
- Full `records` schema per SPEC §3, including reserved nullable fields
- Manual add form: artist, title, year, format (defaults `vinyl`), owner member, notes
- Collection list: cover art placeholder, artist, title, year, owner colour chip
- Sort by artist / title / year / date added; text filter across artist + title
- Edit and delete a record
- Detail view

**Acceptance criteria**
- [ ] A record can be added, edited, and deleted end to end
- [ ] Every reserved field (`discogsReleaseId`, `conditionSleeve`, `userPhotoUrls`, `label`, `catalogNo`, `matrix`, `genres`, `styles`) exists as null and is never written
- [ ] `format` writes `vinyl` but the enum accepts `cd` and `cassette`
- [ ] Owner assignment defaults to the signed-in user's member
- [ ] List renders 500 records without visible lag (virtualized)
- [ ] Unit tests cover sort and filter logic

**Built (2026-12-13):** `src/lib/records.ts` (schema, validation, sort/filter, stats — pure and unit-tested), `src/lib/recordsStore.ts` (Firestore + `useRecords`), pages `Collection`, `RecordDetail`, `RecordEditor`, and generated sleeve art (ADR-038). Writes are not awaited, so saving works offline. 500-record smoothness uses CSS `content-visibility` rather than a virtualization library; confirm it against the real cache in T-05. `year` is nullable (SPEC §3).

**Context notes:** Denormalize `artist` and `title` onto the record — offline search cannot join. `genres` and `styles` are new reserved fields feeding the v2 recommender; create them null, do not populate in v1.

---

## T-04 · Condition field with Goldmine legend

**Depends on:** T-03.

**Scope**
- Single `condition` selector: M / NM / VG+ / VG / G+ / G / P
- Writes the value to **both** `condition` and `conditionMedia`; leaves `conditionSleeve` null
- Inline expandable legend defining each grade in plain language
- Condition shown on list rows and detail view; filterable

**Acceptance criteria**
- [ ] Legend is reachable in one tap from the condition selector
- [ ] Selecting a grade writes both fields; `conditionSleeve` stays null
- [ ] Condition is optional — records save without it
- [ ] Legend copy defines all seven grades

**Context notes:** The legend is a **v1 requirement, not polish**. Most users don't know this scale, and a condition field they can't interpret produces garbage data.

---

## T-05 · Offline persistence and duplicate check

**Depends on:** T-03. **This is the app's core scenario — treat as P0.**

Driving case: user is in a record store, one bar of signal, holding a record, checking whether they already own it.

**Scope**
- Enable the Firestore persistent local cache (see context notes for the correct API)
- Browser support detection with a clear warning on unsupported browsers
- Service worker caches app shell and cover art images
- Duplicate check: search artist + title against the local cache, returns owner and condition
- Persistent offline indicator when disconnected
- Adding a record offline queues the write and syncs on reconnect
- Prominent "Check if I own this" entry point from the home screen

**Acceptance criteria**
- [ ] With the network fully disabled: app opens, full collection browsable, search works
- [ ] Duplicate check returns correct results offline, including the owning member's name
- [ ] A record added offline appears immediately and syncs on reconnect without duplication
- [x] Offline indicator appears within 2s of connectivity loss
- [ ] Test suite covers the offline add → reconnect → sync path
- [ ] **500-record cache read benchmarked against the real IndexedDB cache, not a fixture**
- [x] Unsupported browsers show a warning rather than failing silently

**Context notes:** `enableIndexedDbPersistence` is **deprecated — do not use it.** Correct form:

```ts
initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
})
```

This also resolves the old multi-tab failure, so no rejection handling is needed for that case. **However:** `persistentLocalCache` has been reported to query the cache substantially slower than the deprecated API. Benchmark early — the 500-record target in T-03 depends on it. Firestore web persistence is supported only on **Chrome, Safari, and Firefox**. The cache is not cleared between sessions; a trusted-device prompt was considered and declined (ADR-032).

---

## T-06 · Cloudflare Worker with Firestore write access

**Depends on:** T-01A. **Blocks:** T-07.

Infrastructure seam. Everything requiring a secret goes through here. See SETUP.md §5.

**Scope**
- Worker project (`wrangler`), deployed free tier
- Service-account JWT signing (RS256 via Web Crypto) to obtain a Google access token
- **Access token cached until expiry** — mandatory, not an optimization
- Firestore REST read/write helpers
- Secrets via `wrangler secret`, never in source or `wrangler.toml`
- CORS restricted to the Pages origin
- Health endpoint returning token-mint status

**Acceptance criteria**
- [ ] Worker mints a valid Google access token and caches it until expiry
- [ ] Worker reads and writes a Firestore document via REST
- [ ] `wrangler.toml` contains no secrets and is safe to commit
- [ ] Requests from an unlisted origin are rejected
- [ ] Deployed on the free plan with **no card on file**
- [ ] A cold request completes within the **10ms CPU** budget

**Context notes:** RS256 signing in Workers uses `crypto.subtle.importKey` with PKCS#8 — the service-account PEM needs base64 decoding and header stripping first. Roughly 30 lines. **Free-plan Workers get 10ms CPU per invocation, 128MB memory, 50 subrequests, and only 6 simultaneous outgoing connections.** Minting a token per request will blow the CPU budget; the cache is load-bearing. Free plan is also capped at 1,000 req/min in addition to 100k/day.

---

## T-07 · Discogs proxy, request queue, split-policy cache

**Depends on:** T-06. **Blocks:** T-08, T-13, T-15.

**Scope**
- `/api/discogs/search` and `/api/discogs/release/:id` on the Worker
- **Consumer key + secret** held as Worker secrets (not a personal access token — see notes)
- Unique `User-Agent` on every outbound request
- Serialized request queue reading `X-Discogs-Ratelimit*` response headers
- Exponential backoff on 429
- **Two-tier cache:**
  - `cache/releases/{id}` — CC0 metadata (title, tracklist, format, credits, artist, label, barcode, genres, styles). Long-lived.
  - `cache/prices/{id}` — `lowest_price` + `num_for_sale`. **6h TTL maximum.**
- Structured error responses the client can render

**Acceptance criteria**
- [ ] A cached release is served with zero outbound Discogs calls
- [ ] Price cache entries older than 6h are never served
- [ ] Sustained request bursts never exceed 60/min to Discogs
- [ ] A 429 triggers backoff and eventual success, not a user-facing error
- [ ] Discogs credentials are absent from all client-visible payloads and from the bundle
- [ ] Every outbound request carries the custom `User-Agent`
- [ ] Load test: 100 queued requests complete without a rate-limit failure

**Context notes:** **The rate limit is per source IP, not per token** — 60/min authenticated on a moving 60-second window. Cloudflare Workers egress from a shared, rotating IP pool, so the effective ceiling is neither predictable nor exclusively yours; you may receive 429s you did not cause. Design for that rather than assuming a private budget.

Use **consumer key + secret**, which grants read-only access to public data and avoids tying app traffic to a personal Discogs account. Note that key+secret does *not* authenticate you as a user, which is why user-scoped endpoints will reject it — that is intended here.

The 6h price TTL is **contractual**, from the Discogs API Terms, not a tuning choice. Do not raise it.

---

## T-08 · Discogs search entry flow

**Depends on:** T-07, T-03.

**Scope**
- Search screen calling the Worker proxy, debounced
- Result rows: cover thumbnail, artist, title, year, format
- Selecting a result prefills the add form including `coverUrl`, `discogsReleaseId`, `genres`, `styles`
- "Add manually instead" always visible
- Offline: search disabled with explanation, manual entry offered automatically
- Per-result "Data provided by Discogs" attribution link (see T-15)

**Acceptance criteria**
- [ ] Searching an album returns results and adding one persists Discogs metadata
- [ ] `coverUrl` stores a **Discogs-hosted URL** — no file is ever uploaded
- [ ] A missing or broken `coverUrl` falls back to a placeholder rather than a broken image
- [ ] Manual fallback reachable in one tap from the search screen
- [ ] Offline state shows the manual path, not an error
- [ ] Duplicate warning fires if the release is already owned in the account
- [ ] Attribution link present and not `nofollow`

**Context notes:** Storing image files requires Firebase Storage, which requires the paid Blaze plan. **Reference cover art by URL only.** Image URLs must come from an authenticated API response, but the image itself resolves without auth — so the client can hotlink it directly. Discogs has changed image URL formats before and broken dependent apps, so treat `coverUrl` as refetchable and always ship a placeholder.

---

## T-09 · Wishlist and promote-to-owned

**Depends on:** T-03.

**Scope**
- `wishlist` as its own top-level collection per SPEC §3
- Add to wishlist manually or from Discogs search
- Fields: target price, priority, "found at" notes
- **Promote-to-owned:** copies shared fields, prompts for condition / price paid / purchase date, creates the record, deletes the wishlist item, stamps `promotedFromWishlistAt`
- Wishlist list view with sort by priority and date added

**Acceptance criteria**
- [ ] Wishlist items persist independently of records
- [ ] Promote-to-owned creates exactly one record and removes exactly one wishlist item — atomically
- [ ] `promotedFromWishlistAt` survives promotion
- [ ] Interrupting the promote flow leaves the wishlist item intact
- [ ] Transaction tested against partial failure

**Context notes:** Use a Firestore transaction. A crash mid-promote must not both create the record and orphan the wishlist item. `sourceSuggestionId` is **removed from v1** — nothing generates suggestions; it returns with the v2 recommender.

---

## T-13 · Price display and collection valuation

**Depends on:** T-07.

**Scope**
- `PriceSource` interface: `getPrice(releaseId) → {low, numForSale, currency, source, asOf}`
- Discogs implementation reading `lowest_price` and `num_for_sale` from the release endpoint
- `cache/prices/{releaseId}` with **6h TTL**, fetched on demand
- Per-record display: *"From $12.50 · 8 for sale"*
- Caveat wherever a value renders: *asking price, excludes shipping, not a sale price*
- Collection summary: total cost basis (sum of `pricePaid`) alongside total estimated value
- Pass `curr_abbr` to control currency

**Acceptance criteria**
- [ ] Price renders for any record with a `discogsReleaseId`
- [ ] The asking-price caveat is visible wherever a value is shown — not buried in a tooltip
- [ ] Cached prices are reused within 6h and never beyond
- [ ] Records without a Discogs ID degrade gracefully
- [ ] A second `PriceSource` implementation can be swapped in without touching call sites
- [ ] Cost basis and estimated value are visually distinct
- [ ] No batch/scheduled price refresh exists

**Context notes:** **This is not a range.** The v1.0 spec called for low–median; that data does not exist. `/marketplace/search?release_id=` was restricted to Discogs' own app developers years ago, and the public API exposes only the `lowest_price` and `num_for_sale` aggregates. `lowest_price` is also reported inaccurate on some releases and excludes shipping, which on vinyl is often a third of the real cost. **Do not overstate the number in the UI.**

`price_suggestions` is rejected: it requires seller settings on the authenticating account, and it is Restricted Data that may not be transferred to third parties — which is exactly what serving it to app users would be. The `PriceSource` interface exists so this can be revisited without a rewrite.

Sold-price data remains closed: eBay's Finding API was decommissioned in Feb 2025 and Marketplace Insights is Limited Release, not accepting applicants.

---

## T-15 · Discogs attribution compliance

**Depends on:** T-07. **Contractual requirement — not optional, not polish.**

The Discogs API Terms mandate two notices. Missing them is grounds for API access revocation.

**Scope**
- Trademark notice, prominently placed (footer or about page, implemented in T-01B):
  *"This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC."*
- "Data provided by Discogs" label directly adjacent to **every** surface rendering API data, hyperlinked to the discogs.com page for that data
- Link must **not** carry `rel="nofollow"`
- Audit pass across search results, record detail, wishlist, and valuation views

**Acceptance criteria**
- [ ] Trademark notice reachable from every screen
- [ ] Every view rendering Discogs data carries an adjacent attribution link
- [ ] No attribution link uses `nofollow`
- [ ] Each link resolves to the correct discogs.com release page
- [ ] A checklist in the repo maps each Discogs-data view to its attribution

**Context notes:** Requirement 2 is the intrusive one — it constrains layout on every view touching Discogs data. Design for it rather than retrofitting. Also confirm compliance with the Discogs Application Name and Description Policy: "Spindex" does not contain the Discogs trademark, so it should be fine, but the app name registered on Discogs must match.

---


## T-16 · "Listen on Spotify" link ✅

**Depends on:** T-03. **ADR-037.**

Record detail has a **Listen on Spotify** button that opens `https://open.spotify.com/search/{artist title}` in a new tab.

**Acceptance criteria**
- [x] Button on record detail, styled distinctly from Edit and Delete
- [x] URL built by a pure, unit-tested function; quotes stripped, query URL-encoded
- [x] No API call, no token, works signed out of Spotify
- [ ] When T-18 has resolved a Spotify album ID for the record, link to `open.spotify.com/album/{id}` instead

---

## ~~T-17 · Spike: verify Spotify Development Mode endpoints~~ — withdrawn (ADR-041)

**Depends on:** nothing. **Blocks:** T-18. **Timebox:** half a day.

The 2026-08 audit's lesson: verify the API before writing acceptance criteria. This ticket produces facts, not code.

**Scope**
- Create the Spotify app in the Developer Dashboard (owner's Premium account), redirect URIs `https://bensonhpcheng.github.io/spindex/` and `http://127.0.0.1:5173/`
- Add the owner to the user allowlist
- With a PKCE token, call and record the actual response shape and any errors for: `GET /me`, `/me/albums`, `/me/tracks`, `/me/top/artists`, `/me/top/tracks`, `/search?type=album`
- Record observed rate-limit behaviour (429 + `Retry-After`)
- Read Spotify's current Developer Terms on displaying album art and metadata, for T-21

**Output:** a short findings table in CONTEXT.md under ADR-035, and T-18's acceptance criteria rewritten to match reality.

---

## ~~T-18 · Spotify link (PKCE, browser-only)~~ — withdrawn (ADR-041)

**Depends on:** T-17, T-02. **Blocks:** T-20. **ADR-035.**

**Scope**
- "Link Spotify" per member on the Members screen; one Spotify account per member
- Authorization Code with PKCE in the browser; `VITE_SPOTIFY_CLIENT_ID` as a public build variable (like the Firebase config). No client secret anywhere
- Tokens in localStorage, keyed by member; refresh on expiry; "Unlink" clears them
- Pull saved albums and top tracks → aggregate to albums → write `accounts/{accountId}/listening/{memberId}` (same shape as T-19, `source: 'spotify-api'`)
- Resolve a Spotify album ID for owned records where the match is exact, for T-16's deep link

**Acceptance criteria** (provisional — rewrite after T-17)
- [ ] Link → consent → back in Spindex with the member shown as linked
- [ ] No token or code ever written to Firestore
- [ ] A 401/403 (Premium lapsed, not allowlisted) shows "Spotify unavailable" and hides Spotify surfaces; nothing else breaks
- [ ] Hash router and the `?code=` redirect coexist (callback is handled before the router mounts)

---

## T-19 · Spotify streaming-history import

**Depends on:** T-03. **Blocks:** T-20. **ADR-036.**

**Scope**
- Members screen → "Import Spotify history" for a member; accepts one or more `Streaming_History_Audio_*.json` files (extended history) and `StreamingHistory_music_*.json` (account data, fewer fields)
- Parse in a Web Worker so a multi-year file doesn't freeze the UI
- Aggregate per album: `{artist, album, msPlayed, plays, firstPlayed, lastPlayed, spotifyTrackUri?}`; ignore plays under 30 s and podcasts
- Keep the top 500 albums by `msPlayed` (well under Firestore's 1 MiB document limit); write one document `accounts/{accountId}/listening/{memberId}` with `source: 'export'`, `importedAt`
- Short how-to: where to request the export, and that extended history can take up to 30 days to arrive

**Acceptance criteria**
- [ ] The raw file is never uploaded anywhere: only the aggregate document is written
- [ ] Re-import replaces the previous aggregate, it does not double-count
- [ ] Parser unit-tested against both file formats, including malformed rows
- [ ] One import costs at most a handful of Firestore writes, regardless of file size

---

## T-20 · "On repeat, not on your shelf"

**Depends on:** T-19, T-09. (T-18 withdrawn — the export is the only listening source.)

The first recommender output, and the simplest. Joins a member's listening aggregate against the collection.

**Scope**
- **Mirror view (ADR-039): "On the shelf, never played"** — owned records with little or no listening time, to rediscover or sell
- A section on Home: albums the member has played most that nobody in the account owns, ranked by listening time, shown as generated sleeves
- Each suggestion: "Add to wishlist", "I own this" (opens add form prefilled), "Dismiss" (persisted)
- Albums another member owns show an "already in this account" badge rather than being hidden (ADR-014)
- Matching uses `normalize()` + `sortableName()` from `records.ts` on artist and title

**Acceptance criteria**
- [ ] Nothing enters the wishlist without a tap (ADR-023)
- [ ] Dismissals persist across devices
- [ ] Works fully offline once the aggregate is cached

---

## T-21 · Find covers, and add a record by search (keyless)

**Depends on:** T-03. **ADR-041** (replaces the Spotify-search version).

**Scope**
- **Spike first (an hour):** compare MusicBrainz + Cover Art Archive and the iTunes Search API on the owner's real collection. Both need no key and allow browser calls. Pick by match rate and cover quality
- **"Find covers" for existing records:** one button, looks up each record without a `coverUrl`, shows proposed covers for a quick yes/no, then saves `coverUrl`. Throttled to the source's limit (MusicBrainz: 1 request/second)
- **Add by search:** a search box above the manual form; tapping a result fills artist, title, year and cover
- Manual form stays one tap away, and is the automatic fallback offline
- Covers are cached by the service worker (already configured), so they work offline after first view

**Acceptance criteria**
- [ ] Find covers proposes a match for most of the imported records — *to confirm on the real collection*
- [x] Nothing is saved without a yes (per record, or Use all)
- [x] Failed or missing covers fall back to generated sleeves (ADR-024, ADR-038)
- [x] Attribution shown; one lookup every 3.2 s (iTunes ~20/min); search debounced

**Built:** iTunes Search API first (600px art), MusicBrainz + Cover Art Archive fallback. Matching requires the same artist (or an "X and Y" credit) and tolerates edition suffixes. The spike was skipped: neither host is reachable from the build environment, so the choice rests on documented behaviour and is unit-tested against recorded response shapes.

---

## T-22 · Import from Google Sheet ✅

**Depends on:** T-03. **ADR-040.**

- [x] CSV file or pasted cells; columns matched by name; parsed on device
- [x] Preview with tick boxes; rows already owned start unticked; same-sheet repeats kept
- [x] Owner per row, suggested from Personal Notes; add the second label from the import screen
- [x] Label/catalog #, condition, genre and Discogs release ID carried over when present; country appended to notes
- [x] Batched writes (one round trip per 450 records), works offline

---

## Withdrawn tickets

**T-10 (Spotify public playlist ingestion), T-11 (nightly recommendation job), T-12 (Suggested tray), T-14 (Spotify OAuth) are withdrawn.** *Update 2026-12-13:* T-14's goal returns as T-18 (household-only, PKCE, no Worker) and T-12's tray returns as T-20. T-10 stays withdrawn: public-playlist contents are still unavailable. They are preserved here as rationale, not backlog.

Spotify's February 2026 Developer Mode restructure broke all four:

- **Playlist contents are returned only for playlists the authenticated user owns or collaborates on.** For any other playlist only metadata comes back. T-10's entire premise — paste any public playlist URL, get tracks — is impossible.
- **Development Mode now requires the app owner to hold active Spotify Premium.** A recurring subscription violates the zero-cost, no-card constraint outright.
- **User cap fell from 25 to 5.** Extended Quota requires a registered business with 250k+ monthly active users.
- Batch fetch endpoints were removed and search `limit` cut from 50 to 10, both of which would have multiplied subrequest count against the Worker's 50-per-invocation ceiling.

T-11 and T-12 had no input without T-10. The clustering algorithm, the 30%/2-track threshold, the Suggested tray, and the dismissal-persistence design were all sound — they simply have no data source.

**Replacement (v2, unscheduled):** collection-derived recommendations. Cluster on the artists, labels, genres, and styles already in the user's collection, using Discogs metadata already being fetched. No external taste source, no linking step, works from the first record. The `genres` and `styles` reserved fields in T-03 exist to make this possible without re-fetching every release.

Last.fm and ListenBrainz were evaluated as replacement taste sources and declined for v1 — see ADR-027.
