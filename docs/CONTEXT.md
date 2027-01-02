# Spindex — CONTEXT

Architectural decision records and their rationale.

**Revision:** 2026-08-05. ADRs 001, 002, 007, 016, 018, 019, 020, 021, 022, 023, 024, 025 amended or superseded following an external API audit. ADRs 026–033 added.
**Revision:** 2026-12-13. Spotify reinstated in a narrower form: ADR-026 amended, ADR-027 amended, ADRs 035–038 added. ADR-039 re-scopes the app to a single user and reorders the build by personal value. ADR-040 adds the sheet import; ADR-041 drops Spotify login.

## Project Vocabulary
- **Collection**: Records the user physically owns
- **Wishlist**: Records the user wants to acquire
- **Recommendations**: Album suggestions — **deferred to v2**, see ADR-027 (amended by ADR-036)
- **Listening data**: What a member actually plays, from Spotify (ADR-035) or a Spotify data export (ADR-036). Feeds recommendations; never required to use the app

## Stated Requirements (from kickoff)
1. Log/manage a vinyl collection ✅ v1
2. Link Spotify liked songs (own profile or anyone's) ⚠️ **own profile only, household of ≤5 — see ADR-035.** "Anyone's" remains impossible (ADR-026 point 1)
3. Recommend albums worth acquiring ⏸ deferred to v2, redesigned — see ADR-027
4. Wishlist tracking ✅ v1

---

## Superseded decisions

- **~~ADR-001 (Spotify integration)~~** — Superseded by ADR-026. Called for OAuth liked songs plus public playlist ingestion. Both paths are now closed.
- **~~ADR-002 (Spotify as pluggable taste source)~~** — Superseded by ADR-026. The reasoning was sound and the risk it hedged against (Development Mode's 25-user cap) was correctly identified. The hedge simply failed: the uncapped fallback path was itself removed.
- **~~ADR-007 (Recommendation engine: gap-filling)~~** — Superseded by ADR-027.
- **~~ADR-020 (Song → album clustering threshold)~~** — Superseded by ADR-027. Retained as design reference: the clustering logic was correct, it has no input.
- **~~ADR-021 (First-run: 3 records, then Spotify)~~** — Amended by ADR-026. The 3-records-first prompt survives. *Re-amended by ADR-035:* Spotify linking returns, but as an opt-in on the Members screen, never as a first-run step.
- **~~ADR-022 (Threshold as percentage of tracklist)~~** — Superseded by ADR-027. Sound reasoning, no data source.
- **~~ADR-023 (Suggested tray, never auto-add)~~** — Deferred with ADR-027. The principle — suggestions never silently enter the wishlist — carries forward to the v2 recommender unchanged.

---

## Active decisions

- **ADR-003 (Core purpose):** Primary job is tracking *physical* albums owned — vinyl first, but format-aware. With recommendations deferred, this is now the app's whole identity rather than its centre of gravity.
- **ADR-004 (Name & format scope):** Project name **Spindex**. Vinyl-first for v1, but `format` enum in schema from day one (vinyl | cd | cassette) so adding formats is a UI change, not a migration.
- **ADR-005 (Data entry):** v1 = Discogs search (primary) + manual entry (fallback). Deferred to v2: barcode scan, Discogs bulk collection import.
- **ADR-006 (Pressing granularity):** Album-level in v1 (artist + title + year + cover art). Pressing detail (label, catalog #, matrix, variant) deferred. Schema reserves nullable `discogs_release_id` + pressing fields so v2 can enrich without re-entry.
- **ADR-008 (Buy path):** Wishlist items surface the Discogs lowest asking price + outbound link. No price *alerting* in v1.
- **ADR-009 (Stack):** Firebase — Firestore for data, Firebase Auth for accounts. Frontend deployed as a PWA on GitHub Pages.
- **ADR-010 (Rec computation timing):** *Moot in v1* — no recommendations, no scheduled job. The principle (never compute synchronously against a rate-limited API on page render) carries forward to v2.
- **ADR-011 (Wishlist model):** Wishlist is its **own top-level collection**, not a boolean flag on owned records. Wishlist items carry fields owned records don't (target price, priority, "found at" notes) and vice versa (condition, purchase price, purchase date). **Promote-to-owned is a first-class action** — copies shared fields, prompts for owned-only fields, deletes from wishlist, retains a `promoted_from_wishlist_at` timestamp.
- **ADR-012 (Compute layer):** **Cloudflare Workers + Firestore on Spark.** Workers hold the Discogs proxy and all secrets. Free tier, no card. Known cost: writing to Firestore from a Worker requires signing a service-account JWT via Web Crypto (~30 lines, RS256). *Amended:* the Cron Trigger half of this decision is unused in v1 — see ADR-030.
- **ADR-013 (Ownership attribution):** Records carry an `owner_member_id` pointing at a `members` subcollection under the account. v1 members are **labels, not logins** — no auth per member. Upgrade path: attach `auth_uid` to an existing member doc rather than migrating free-text strings. Account = shared household container.
- **ADR-014 (Rec scoping):** *Deferred with ADR-027.* When the v2 recommender lands, suggestions remain per-member and do not filter out albums owned by other members — a non-blocking "already in this account (Sarah)" badge informs without deciding.
- **ADR-015 (Condition):** Single overall condition field using the **Goldmine scale** (M / NM / VG+ / VG / G+ / G / P), with an inline **grading legend** in the UI explaining each grade. Schema keeps `condition_media` and `condition_sleeve` as nullable fields so v2 can split without migration; v1 writes the single value to `condition_media`.
- **ADR-016 (Valuation) — AMENDED:** Track `price_paid` + `purchase_date` per record. Collection value = sum of cached Discogs `lowest_price`. *Amended:* refreshed **on demand with a 6h TTL**, not on a nightly cron — see ADR-029. Display both cost basis and current estimated value. Not financial advice.
- **ADR-017 (Offline) — AMENDED:** Offline browse + duplicate check is a **core v1 requirement**, not polish. Driving scenario: standing in a record store with poor signal, checking whether a record is already owned. *Amended implementation:* the `enableIndexedDbPersistence` API named in the original decision is deprecated; use `initializeFirestore` with `persistentLocalCache` and `persistentMultipleTabManager` — see ADR-032.
- **ADR-018 (Valuation source) — AMENDED:** Real sold-price data is **unavailable at zero cost**. eBay Finding API decommissioned Feb 2025; Marketplace Insights is Limited Release and not accepting new applicants; Discogs `price_suggestions` requires a Seller account. *Amended:* the original decision called for a "lowest–median active listing range." **That range does not exist** — see ADR-028. Implemented behind a `PriceSource` interface so a better source can slot in later.
- **ADR-019 (Discogs token strategy) — CORRECTED:** The original decision stated the 60 req/min limit is *per token*. **It is per source IP.** See ADR-030 for the corrected strategy and its consequences.
- **ADR-024 (Images) — AMENDED:** Cover art referenced by **Discogs-hosted URL only**. No file storage in v1 — Firebase Cloud Storage requires Blaze on new projects. User-uploaded photos **deferred**, to revisit after v1 (likely Cloudflare R2 free tier). Schema reserves a nullable `user_photo_urls` array. *Amended:* image URLs must be obtained from an authenticated API response, though the image itself resolves without auth. Discogs has changed image URL formats before and broken dependent apps — treat `cover_url` as refetchable and always ship a placeholder fallback.
- **ADR-025 (Zero-cost operating envelope) — AMENDED:** Every component must sit on a free tier with no card on file.
  - Firestore (Spark): 50k reads / 20k writes / day, 1GB
  - Firebase Auth: **email + Google sign-in only** — phone auth bills
  - Cloudflare Workers: 100k req/day **and 1,000 req/min**; per invocation **50 subrequests, 10ms CPU, 128MB memory, 6 simultaneous outgoing connections**
  - Cron Triggers: 5 per account — unused in v1
  - GitHub Pages at `username.github.io/spindex` — no custom domain
  - Discogs API: free, but see ADR-031
- **CONSTRAINT (rejected Blaze):** Firebase Spark **cannot make outbound network calls from Cloud Functions** and **cannot run scheduled functions**. Outbound calls are a hard requirement. → Requires a free external compute layer. See ADR-012. Discogs secrets must NOT ship in frontend JS — a server-side proxy is mandatory.

---

## New decisions (2026-08-05 audit)

- **ADR-026 (Spotify removed from scope):** All Spotify integration is **removed from v1**, and no streaming service replaces it. Spotify's February 2026 Developer Mode restructure closed every path the design depended on:
  1. Playlist contents are returned only for playlists the authenticated user **owns or collaborates on**. For any other playlist, only metadata is returned. ADR-002's primary, uncapped, no-OAuth path cannot obtain tracks.
  2. Development Mode requires the app owner to hold an **active Spotify Premium subscription**; the app stops working if it lapses. This is a recurring card-on-file cost — a direct violation of the governing constraint.
  3. The per-app user cap fell from 25 to **5**. Extended Quota now requires a registered business with 250k+ monthly active users.

  Also removed in the same migration: `GET /users/{id}/playlists`, batch fetch endpoints, and search `limit` cut from 50 to 10.

  *Rationale for removing rather than working around:* every workaround costs money or requires a business entity. The zero-cost constraint is non-negotiable by prior decision, so this is not a close call.

  *Consequence:* the `TasteSource` seam from SPEC v1.0 §2 is **deleted, not left dormant.** An interface with no viable implementation is a placeholder, not a seam, and should not enter the codebase.

- **ADR-027 (Recommendations deferred and redesigned):** Recommendations move to **v2** and change their input entirely. Rather than deriving taste from a streaming service, the v2 recommender will **derive it from the collection itself** — clustering on artists, labels, genres, and styles already present, using Discogs metadata the app already fetches.

  *Options considered:*
  - **A. Cut recommendations from v1** — chosen for v1.
  - **B. Replace the taste source** (Last.fm's free API, or ListenBrainz) — declined. Adds a new external integration to replace one that just proved fragile, and re-introduces a user-linking step that ADR-021 showed is friction before the core mental model lands.
  - **C. Collection-derived** — chosen for v2. Weaker signal than real listening data, but zero new dependencies, no linking step, and it works from the first record added.

  *Schema consequence:* `genres` and `styles` are added as reserved nullable fields on `records` so v2 can cluster without re-fetching every release.

  *Carried forward unchanged from the withdrawn design:* suggestions never auto-populate the wishlist (ADR-023), dismissals persist, and per-member scoping shows a non-blocking ownership badge rather than filtering (ADR-014).

- **ADR-028 (Price display is not a range):** v1 displays Discogs **`lowest_price` + `num_for_sale`** as a single figure — *"From $12.50 · 8 for sale"* — not a low–median range.

  *Rationale:* the public API exposes only these two aggregates. `/marketplace/search?release_id=` returned a listing distribution but was restricted to Discogs' own app developers years ago and is closed to third parties. `price_suggestions` returns proper per-condition values but requires seller settings on the authenticating account **and** is classified as Restricted Data that may not be transferred to third parties — serving it to app users would be exactly that. Rejected on both counts.

  *Honesty requirement:* `lowest_price` is reported inaccurate on some releases and excludes shipping, which on vinyl is frequently a third of the real cost. The caveat — *asking price, excludes shipping, not a sale price* — renders wherever a value appears, never in a tooltip. This extends the valuation-honesty principle already established in ADR-018.

- **ADR-029 (Discogs caching policy is contractual):** The Discogs API Terms forbid displaying Content more than **six hours** older than what is on Discogs' own site, and forbid caching longer than necessary to serve users. Cache policy therefore splits by data class:
  - **CC0 data** (titles, tracklists, formats, credits, artists, labels, barcodes): long-lived cache. Permitted because CC0 grants unrestricted downstream use of this specific data. This is a deliberate, documented reading — not an oversight.
  - **Restricted data** (`lowest_price`, `num_for_sale`, anything marketplace): **6h TTL maximum**, fetched on demand.

  *Consequence:* this **kills batch price refresh.** A nightly cron leaves prices up to 24h stale at display time, which the 6h rule forbids. The scheduled-job half of ADR-012 is therefore unused in v1.

- **ADR-030 (Discogs rate limiting — corrected):** The limit is **60 req/min per source IP** (25 unauthenticated), tracked as a moving average over a 60-second window. ADR-019's "per token" framing was wrong.

  *Consequence:* Cloudflare Workers egress from a shared, rotating IP pool. The effective ceiling is neither predictable nor exclusively ours, and 429s may arrive that we did not cause. Design treats 429 as a normal operating condition, not an exception.

  *Auth choice:* **consumer key + secret**, which grants read-only access to public data and avoids tying app traffic to a personal Discogs account. Note that key+secret does not authenticate as a *user*, which is why user-scoped endpoints reject it — intended here. A unique `User-Agent` is mandatory on every request.

- **ADR-031 (Discogs pricing risk):** The Discogs API is free with no paid tier, but the Terms explicitly **reserve the right to charge for access in future.** This is an unhedged risk to the governing constraint and is outside our control.

  *Fallback identified, not solved:* the monthly CC0 data dumps at `data.discogs.com` would remove the API dependency for metadata entirely. At multi-GB they do not fit Firestore's 1GB Spark limit, so adopting them would require rearchitecting storage. Logged so the option is not rediscovered under pressure.

- **ADR-032 (Offline persistence API):** Use `initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})})`. The `enableIndexedDbPersistence` call named in ADR-017 is deprecated.

  *Upside:* the multi-tab failure that ADR-017 required graceful handling for is resolved natively. That handling is no longer needed.

  *Risk accepted:* `persistentLocalCache` has been reported to read from cache substantially slower than the deprecated API. Since offline browse is P0 and the target is 500 records, this must be benchmarked against the real IndexedDB cache early rather than assumed.

  *Scope limit:* Firestore web persistence supports **Chrome, Safari, and Firefox only.** Unsupported browsers get an explicit warning rather than silent degradation.

  *Declined:* Firebase advises prompting users to confirm they are on a trusted device before enabling persistence, since the cache is not cleared between sessions. Declined for v1 — a record collection is not sensitive enough to justify the friction on a P0 path. Revisit if the data model ever carries purchase or identity information beyond price paid.

- **ADR-033 (Attribution is a build requirement):** The Discogs API Terms mandate two notices, and missing them is grounds for access revocation:
  1. A prominent trademark/non-affiliation notice.
  2. *"Data provided by Discogs"* directly adjacent to **every** surface rendering API data, hyperlinked to the source discogs.com page, **without `nofollow`.**

  Requirement 2 constrains UI layout across search results, record detail, wishlist, and valuation views. It is tracked as its own ticket (T-15) rather than a checkbox, because retrofitting attribution into a finished layout is materially harder than designing for it.

- **ADR-034 (T-01 split):** The original T-01 bundled six unrelated concerns — scaffold, PWA manifest, service worker, CI/CD, test harness, env config — while blocking all thirteen remaining tickets. Split into **T-01A** (scaffold + tests, ends with a working local app) and **T-01B** (PWA + Pages deploy), so that a stall in deploy plumbing cannot block T-02 onward.

---

## New decisions (2026-12-13 — Spotify reinstated)

- **ADR-035 (Spotify reinstated for the household) — amends ADR-026:** The owner already holds an active Spotify Premium subscription for personal listening. ADR-026's objection 2 — Premium as a recurring card-on-file cost — was correct as written, but the cost is **sunk, not incremental**: Spindex adds nothing to the bill. Objection 3 (5-user cap) does not bind a household app whose members are already few. Objection 1 (only owned/collaborative playlists) still holds and still rules out reading *anyone's* library.

  *Decision:* reinstate Spotify for **household members' own libraries only**, via **Authorization Code with PKCE run entirely in the browser.**
  - **No Worker, no secret.** PKCE needs only the public client ID, so calls go browser → `api.spotify.com` directly. This sidesteps the Worker's 50-subrequest ceiling that ADR-026 cited against the reduced batch/search limits.
  - **Tokens stay on the device** (localStorage), never in Firestore. Only derived listening aggregates are written to Firestore (ADR-036's shape).
  - **Scopes:** `user-library-read`, `user-top-read`. Nothing that writes to Spotify.
  - **Members ≤ 5,** each added by hand to the Spotify Developer Dashboard allowlist.
  - **Opt-in, per member, on the Members screen.** Never a first-run step (ADR-021).

  *Risk accepted:* if the owner's Premium lapses, Spotify linking stops working. The app must degrade to "not linked" — collection, wishlist, and Discogs are unaffected. Spotify is an enhancement, never a dependency.

  *Process rule (from the 2026-08 audit):* the endpoints this relies on (`/me/albums`, `/me/tracks`, `/me/top/{type}`) must be **verified live in Development Mode before acceptance criteria are written** — ticket T-17 is that spike. The v1.0 spec was internally consistent and externally wrong; this one will not be.

  *Not reinstated:* public-playlist ingestion (T-10). Still impossible.

- **ADR-036 (Spotify data export import) — amends ADR-027:** Any Spotify user — Premium or not, allowlisted or not — can request their own data at Spotify Account → Privacy → *Download your data*. The **Extended streaming history** file lists every play with track, artist, album, and milliseconds played.

  *Decision:* Spindex accepts that file and **parses it in the browser.** Only an aggregate (top albums by listening time, capped) is written to Firestore. The raw file never leaves the device.
  - **Zero external calls,** so zero rate limits, zero Worker cost, zero dependency on Developer Mode.
  - **No file storage needed,** so the Blaze-only Firebase Storage restriction (ADR-024) does not apply.
  - **Works for everyone,** including members who will never be on the 5-user allowlist.

  *Why both ADR-035 and ADR-036:* they cover each other's gaps. The API is live but shallow (saved albums, recent top items). The export is deep — years of history — but manual and delivered in days to weeks. If Premium lapses, the export path still works.

  *Consequence for ADR-027:* the v2 recommender gains a strong input. Its first output is the simplest one: **"You've played it for hours, but it isn't on your shelf."** Collection-derived clustering remains as the fallback for members with no listening data. ADR-023 (suggestions go to a tray, never straight into the wishlist) and ADR-014 (ownership badge rather than filtering) apply unchanged.

- **ADR-037 ("Listen on Spotify" link):** Record detail carries a **Listen on Spotify** button linking to `open.spotify.com/search/{artist title}`. No API, no token, no rate limit; works for every member, linked or not. On phones with the Spotify app installed, the link hands off to the app. The use case is the record store: hear it before you buy it. A deep link to the exact album needs a Spotify album ID, which arrives with T-18 and replaces the search link where known.

- **ADR-038 (Presentation is a requirement):** A collection app is looked at far more than it is typed into, so visual quality is in scope from T-03 onward, not deferred to a polish pass.
  - **Generated sleeves.** Every manual entry — and every Discogs cover that fails to load (ADR-024) — gets deterministic generated sleeve art: two hues and a pattern hashed from artist + title, typeset with the names. Same record, same sleeve, on every device, with no stored file.
  - **The disc is the owner.** Each sleeve has a vinyl disc behind it whose label takes the owning member's colour (ADR-013), and the disc slides out on hover and on the detail page.
  - **Warm dark theme first,** light theme following the system setting. System font stacks only (a serif for display text, system sans for body): the offline app shell must make zero font requests.
  - **Large collections:** off-screen sleeves use CSS `content-visibility: auto`, so the browser skips their layout and paint. This meets the T-03 500-record target without a virtualization library. If the real-cache benchmark (ADR-032) shows lag, a windowing library is the fallback.

- **ADR-039 (Spindex is a personal app):** Spindex has exactly one user, its owner. The household design (ADR-013) was a hedge for a use that does not exist. This changes priorities, not the schema.

  *What one user changes:*
  | Area | Household assumption | Single user |
  |---|---|---|
  | Members | Core concept, shown everywhere | **Kept in the schema, hidden in the UI** while there is one member. Owner picker, owner chips and per-member share appear only once a second member exists. Nothing is deleted, so the household path costs nothing to keep |
  | Spotify 5-user cap | A constraint | Irrelevant |
  | Spotify Premium risk | Breaks features for others | Affects only the person who chose to let it lapse |
  | Recommendation scope (ADR-014) | Per member, with ownership badges | One person's listening against one shelf |
  | Members screen | Household management | Becomes **Settings**: Spotify link, history import, then household labels last (T-18/T-19) |

  *The jobs, ranked by how often they happen:*
  1. **"Do I own this?"** — in a record store, on a phone, often offline. Weekly. *Must be instant and must work offline.*
  2. **Getting records in.** Front-loaded: hundreds at the start, then one or two per trip. Typing every one by hand is the biggest risk of abandoning the app.
  3. **"What should I buy next?"** — answered by listening data: albums played for hours but not owned.
  4. **Enjoying the shelf** — browsing, rediscovering, stats. This is why presentation matters (ADR-038).
  5. **"What is it worth?"** — occasional curiosity, not a weekly need.

  *Consequence: build order changes.*
  - **PWA install + offline (T-01B, T-05) move to the front.** Job 1 is the core scenario and does not work yet: without a service worker, the app shell needs signal to load.
  - **Spotify search as the add path (T-21) moves ahead of Discogs.** Once T-18 has a token, searching Spotify gives real cover art, the exact year and an album ID in one tap, straight from the browser. That fixes job 2, makes the shelf look like the real records (job 4), and needs no Worker. Discogs search (T-08) stays for pressings and for albums Spotify does not carry.
  - **Discogs (T-06/T-07/T-13/T-15) becomes optional,** needed only for prices (job 5) and pressing-level detail. Most of the Worker complexity in this spec exists for the least frequent job.
  - **T-20 gains its mirror image:** "on the shelf, never played" — records owned but absent from the listening history, to rediscover or sell.

- **ADR-040 (Import from the existing sheet; two owner labels):** The owner already keeps the collection in a Google Sheet (columns: Artist/Band, Album Title, Release Year, Label / Catalog #, Country/Pressing Info, Format, Genre/Sub-Genre, Condition, Cleaned/Serviced, Personal Notes, Estimated Value, Discogs URL). Retyping it would be the first reason to abandon the app.
  - **CSV or paste, parsed on the device.** File → Download → CSV, or copy-paste (tab-separated). No Google API, no OAuth, nothing uploaded. Columns are matched by name, so reordering the sheet does not break it.
  - **Owner labels: exactly two in practice,** the owner and their partner. Members stay labels (ADR-013). This is the case ADR-039's "hidden until a second member exists" rule was written for: add the second label and the owner UI appears everywhere.
  - **Owner suggested from the note.** The sheet's "Personal Notes" records provenance ("<name> Dad", "Target", "gift"). A note that mentions a label's name suggests that label; everything else defaults to the owner. Every row is editable before import.
  - **Reserved fields may be written by import.** T-03 kept `label`, `genres`, `discogsReleaseId` and `condition` null for manual entry. Throwing away data the owner already typed would be worse than writing a v2 field early, so import fills them when the sheet has them. Manual entry is unchanged.
  - **Re-import is safe:** rows already in the collection (artist + title, ignoring case, accents, articles and punctuation) start unticked. Repeats *within* the sheet are kept, because two copies of one album (an original and a reissue) are both real.

- **ADR-041 (No Spotify login) — amends ADR-035:** The owner does not want to link Spotify accounts. T-17 and T-18 are withdrawn. What survives needs no login: the Listen on Spotify link (T-16) and the streaming-history import (T-19), which reads the owner's own data export.
  - *Consequence for T-21:* adding by search can no longer use the Spotify API. Replace it with a **keyless** catalogue that browsers can call directly: MusicBrainz + Cover Art Archive (no key, CORS-enabled, 1 request/second, strong on vinyl releases), or the iTunes Search API (no key, good artwork). T-21 starts with a short check of which one returns better covers for this collection.
  - *Upside:* the same source can **fill in covers for the imported records**, which is the biggest single improvement to how the shelf looks (ADR-038).

- **ADR-042 (No sign-in screen) — amends ADR-009:** The owner does not want a login. Removing auth entirely is not an option: the repo and URL are public, and Firestore rules are the only lock on the data. Without auth, anyone with the link could read or wipe the collection.
  - **Decision: silent anonymous sign-in.** On first open the app calls `signInAnonymously`; Firebase persists that identity, so it is invisible from then on. Security rules are unchanged (`request.auth.uid == accountId` holds for anonymous users), and it is free on Spark.
  - **Backup is opt-in:** Settings → *Back up with Google* calls `linkWithPopup`, which upgrades the same uid, so the collection is untouched. That is also how a second device reaches the same collection. If that Google account already has a collection, the user is asked before switching to it.
  - **Sign out is hidden for anonymous users:** signing out would abandon the collection with no way back.
  - **Known limit:** on iPhone, Safari and an installed home-screen app keep separate storage, so each gets its own silent identity. *Install first, then import inside the installed app* — or link Google in both. If anonymous sign-in is disabled in the console, the old sign-in screen appears as a fallback with instructions.

- **ADR-043 (Basic Spotify export: albums via liked songs) — amends ADR-036:** The first real export was Spotify's **Account data**, not the Extended streaming history. Its `StreamingHistory_music_*.json` covers one year and has artist + track but **no album**.
  - *Decision:* recover albums by joining each play to the liked songs in `YourLibrary.json`, which carry the album. On the owner's export this ties **34%** of listening time to an album. The rest still counts toward artist totals, which drive "Your shelf, by how much you play it" and "Top artists".
  - *Consequences:* "On repeat" leans toward albums with liked songs on them. The page says so and suggests requesting the Extended history, which the same importer reads (album on every play, account lifetime) with no code change.
  - *Privacy:* the importer takes the zip as-is but decompresses only `StreamingHistory_music_*`, `Streaming_History_Audio_*` and `YourLibrary.json`. Address, payment, message and search files are never opened. Firestore stores totals only (`accounts/{a}/listening/{memberId}`, ≤ 300 albums, ≤ 1,000 artists, ≤ 500 saved albums, ~80 KB), with shape limits in the rules.
  - *Matching:* an album counts as owned when the artist matches and the title matches apart from an edition suffix ("50th Anniversary", "Deluxe", "Remastered"). *Led Zeppelin II* is not *Led Zeppelin*. "On repeat" needs at least 2 different songs, so one viral single does not read as a favourite album.

- **ADR-044 (Cover photos without Storage):** Covers can be uploaded from a photo, still at zero cost. The browser centre-crops it square, scales it to ≤ 600 px and re-encodes it as JPEG until it is ≤ 180,000 characters. It is stored as a data URL in `coverUrl` (rules: `optStr(coverUrl, 180000)`; `acceptableCover` accepts only https links or `data:image/(jpeg|png|webp)`). The form also offers **Find automatically** (iTunes → MusicBrainz), and a new record saved without a cover is looked up in the background. *Trade-off:* each uploaded cover adds ~50–160 KB to the record listener's first load; fine at a few hundred records, and Spark counts reads per document, not bytes.

- **ADR-045 (Two jobs: track physical copies, recommend what to buy):** Owner decision, 2026-12-24. Spindex does two things.
  1. **Track owned physical copies, vinyl or CD.** `format` (already in the schema since ADR-004) is now chosen on the form (Vinyl | CD), read from a sheet's Format/Media column or "CD" in the title or note, counted in stats, filterable in Collection, and drawn differently (a CD shows a silver disc and a jewel-case hinge). Owning the vinyl does not make the CD a duplicate. Cassette stays valid data but is not offered.
  2. **Recommend physical copies to buy from the Spotify export.** "Listening" becomes **Buy next** (`/buy`; `/listening` redirects). One ranked list: score = hours × (1.5 if saved) + 0.5 if saved + 0.1 per different song (max 8) + 0.3 if you own something by the artist. Each item shows its reasons. Anything owned in any format is left out. Second list: artists played ≥ 2 h with nothing on the shelf, with their most-played album as the first buy. "Not interested" hides an item for good. Shelf-by-plays moves to a collapsed "Rediscover your shelf"; the top-artists chart is dropped.
  - Home shows the top of Buy next, or a prompt to upload the Spotify data.

- **ADR-046 (Now Spinning: turntable play log):** Owner decision, 2026-12-24. An iPad mini at the record station logs real plays.
  - *Screen:* `/spin` ("Spin" in the nav). Big covers: Played recently, then the rack A–Z, with search. One tap logs a play for the selected member (remembered per device). The toast offers **Undo** for 10 s. A second tap on the same record within 20 minutes asks first ("flipped to side B?"). **Station mode** hides the header and footer, but never save-error banners. The Screen Wake Lock keeps the iPad awake while the page is open.
  - *Data:* one batch per play writes `accounts/{a}/plays/{id}` {recordId, memberId, playedAt} plus `playCount: increment(1)` and `lastPlayedAt` on the record. Lifetime counts then cost no extra reads; the play log is kept for later stats (calendar, per member, per year). Rules: plays are create/delete only (no edits) and shape-checked; `playCount` is a non-negative int.
  - *Shown so far:* play count and last-played date on the record page, play count on each Spin tile, and a "Most played" sort in Collection. Stats page (cost per play, calendar, vinyl vs Spotify) comes next.
  - *Cost:* 2 writes per play; even 50 plays a day is 0.5% of Spark's 20k daily writes.

- **ADR-047 (Tracklists and various-artists records):** Owner request, 2026-12-24.
  - *Tracklist:* stored on the record as `tracks` [{pos, title, artist|null, ms|null}], max 150 (rules: `optList(tracks, 150)`). **Find automatically** tries MusicBrainz first: a release search filtered by the record's format (vinyl/CD), then the release lookup (1.1 s apart, per its rate limit). It keeps printed vinyl positions (A1, B2), so sides group correctly. iTunes search + lookup is the fallback (CD/digital order, disc-track as "2-4"). New records look theirs up in the background, like covers. **Type it in** takes one track per line, with "Side A" headers, "1." or "A1" numbering, "Artist – Title" on compilations and optional 3:45 times. The editor round-trips its own text.
  - *Various artists:* a form checkbox sets the artist to "Various Artists" (`isVarious` also accepts "Various", "V.A."). Per-track artists are shown, and kept only when they differ from the album artist.
  - *Search:* `filterRecords` also matches tracks, so "Hendrix" finds a Woodstock compilation. Home shows the matching track under the album (♪ A1 Jimi Hendrix – Purple Haze).
  - *Not done:* real MusicBrainz/iTunes responses are untested from the build sandbox (hosts blocked). Tests use their documented response shapes.
- **ADR-048 (One shelf, separate logins):** Owner request, 2026-12-24. The owner chose a shared collection with one login per person (option C), over a label on one login (A) or two separate collections (B), so that each person uploads their own Spotify export.
  - *Model:* the collection still lives at `accounts/{ownerUid}`. `accounts/{a}/access/{uid}` grants a signed-in person access; `users/{uid}.accountId` tells each device which collection to open (`resolveAccountId`, cached in localStorage). Rules: `hasAccess` = owner, or `exists(access/{uid})`. The owner pays no extra read; a member pays one `exists()` per request.
  - *Invite:* Settings → Share this shelf → Invite on an owner label. This creates `invites/{code}` (24 random characters, 7-day expiry) and a link `#/join/{account}/{code}`. Joining requires a Google sign-in (not anonymous). One batch writes access + users and deletes the invite, so a link works once (`getAfter` proves who used it). The joiner's uid is put on the label (`authUid`).
  - *Each person's own data:* Buy next, the Spin listener and the default owner on Add all start at "my label" (`myMemberId`: the label with my uid, else the owner's unclaimed label). Spotify listening already lived per label.
  - *Removal:* the owner removes access (deletes access/{uid}, clears authUid); the member's records stay. A member can Leave. Neither can delete the other's data beyond what labels already allowed.
- **ADR-049 (Editions, manual entry, and one spreadsheet contract):** Owner request, 2026-12-24.
  - *Editions:* `edition` ∈ standard | live | exclusive | limited | reissue, plus free-text `variant` (≤ 200: shop, colour, numbering, venue). Older records read as standard. Search suggests one from the title (`detectEdition`: "Live at…", "Remastered"…), and the result list shows it. A shop exclusive is usually catalogued as the regular album, so the tip says: pick the regular album, then set the edition. Collection tags show LIVE / EXCL / LTD.
  - *Manual entry:* when search finds nothing or fails, the panel says so and offers **Enter it manually**, which carries the typed text into Title and focuses Artist. "Or type everything in" is offered up front too.
  - *Spreadsheet contract:* `templateColumns()` is the single spec for header, required, help, allowed values, length and year range. It generates the Excel template (dropdowns, length/year validation, frozen header, a "How to fill in" sheet, owner names prefilled) and the CSV. Tests assert that every template header maps to an importer column, every dropdown value parses to a value the rules accept, and the limits appear verbatim in `firestore.rules`. A sheet filled in from the template's own examples imports with zero warnings.
  - *Import:* reads .xlsx directly (`readXlsx`, via fflate, which was already bundled) as well as CSV/paste. Cells the database can't store as written (an unknown owner, edition, format or grade; a non-year; an over-long label) import blank or as the default, and each one is listed on its row before import. Nothing is dropped silently.
- **ADR-050 (Real covers by default; backfill new fields):** Owner request, 2026-12-24.
  - *Default:* a record saved with no cover (`coverUrl` null) gets one looked up automatically. Generated art is the fallback when nothing is found, or when the owner picks **Use generated art**, which stores `coverUrl: 'generated'` so automatic lookup leaves the record alone (no rules change: it's a short string).
  - *One queue:* `lookupCover` serialises every automatic lookup (shelf + Buy next) 3.2 s apart, under iTunes' ~20/min, and caches answers on the device (`spindex.coverCache`, 3000 entries; misses retried after 30 days; network errors not cached). Buy next and the Home teaser show looked-up covers through `<Sleeve lookup>`; nothing is written to the database for albums you don't own. "Bought it" reuses the cached cover.
  - *Backfill:* `<AutoCovers>` runs in the background on any screen: editions for records saved before ADR-049 (`editionFromRecord`: title, then clear phrases in notes; one batch, no network), then covers, then tracklists (4 s apart for MusicBrainz; misses retried after 30 days). Variant details are not guessed; notes stay as they are.
- **ADR-051 (The edition shapes the cover search):** Owner request, 2026-12-24.
  - *Live:* only a live album's cover is accepted for a live record, and a studio record never gets a live cover. An exact-title match of the wrong kind is kept only as a last resort.
  - *Reissue:* prefers "(Remastered)"/"(Deluxe)" artwork when the catalogue has both.
  - *Exclusive / limited with details:* first searches MusicBrainz *releases* (not release groups) for the album in that format, and picks the pressing whose disambiguation, packaging or label shares words with the details ("Rough Trade", "splatter"; generic words like "exclusive", "vinyl", "limited" are ignored). It uses that release's Cover Art Archive image if it loads, else the album's usual cover.
  - *Cache:* the key includes edition, details and format, so the same album as a plain LP and as an exclusive are separate answers.
  - *Editing:* changing a record's edition or details re-runs the search, unless the cover is your photo, generated art chosen on purpose, or a cover picked in that same edit.
- **ADR-052 (Devices out of step):** Owner report, 2026-12-24: "PC and iOS web app don't sync readily; old saves on the PC don't have the new fields."
  - *Causes:* (1) a PC tab or iPhone Home Screen app kept running the version it first loaded. The service worker only looks for updates on a full page load, which those rarely do. (2) The iPhone Home Screen app keeps its own storage, separate from Safari, so it is a separate anonymous account until Sync with Google is done inside it. (3) Rules older than the app reject writes with new fields (permission-denied), which Firestore rolls back quietly.
  - *Fixes:* the app registers its own service worker (`src/lib/pwa.ts`, autoUpdate: a new version installs and reloads) and checks for updates on every return to the foreground and hourly. Settings → **This device** shows the sync state (from snapshot metadata, no extra reads), the account, the collection code and record count (two devices match when the code matches), the app version and build time, and a Check for update button. A permission-denied save now says the rules are likely out of date.
  - *Backfill:* once a device runs this version, ADR-050's backfill gives older records their new fields; the form already shows Edition on every record (missing reads as Standard).
  - *Buy next stuck on generated art:* `findCover` returned null (a "miss", cached 30 days) when iTunes refused a burst and MusicBrainz had nothing. Now it throws unless a source actually answered, so refusals aren't remembered; the cache moved to `spindex.coverCache2` to drop poisoned misses; lookups are 4 s apart (15/min); on-screen covers retry a failed search up to 3 times, a minute apart.
- **ADR-053 (Pasting tracklists):** Owner request, 2026-12-24. `normalizeTracklistLines` tidies a paste before parsing: editor line numbers (1, 2, 3… on every line, when one of them is a side header), tabs, Discogs credit lines (Written-By – …), and Discogs' one-cell-per-line copy (a position on its own line is joined with the lines after it, so wrapped artist lists survive). `readHeader` accepts quoted and worded sides ("\"Side One\"" → A, "Side 3" → C) and Disc/CD headers (positions 2-1…). Titles lose surrounding quotes, even unmatched ones; artists lose Discogs' `*` and `(12)` marks. Discogs' "Artist– Title" (no space before the dash) splits. A record not marked Various still keeps per-track artists when ≥ 75 % of lines are "Artist – Title" with an en/em dash and at least two artists.
- **ADR-054 (Scan a barcode, or look up a catalog number):** Owner request, 2026-12-25. The owner chose barcode + catalog number over recognising the cover from a photo, which needs a paid service and a server to hide its key.
  - *Reading:* `zxing-wasm` (MIT) decodes on the device; iPhone Safari has no built-in barcode reader. About 1 MB, loaded only when the scanner opens, served from our own site and not precached (a lookup needs a connection anyway). The check digit must be right and two reads in a row must agree. No camera or permission: a photo of the barcode, or typing the number, works too.
  - *Lookup:* `findPressings` asks MusicBrainz releases by `barcode:` (12- and 13-digit spellings) or `catno:` (usual spacings, then an exact comparison ignoring spaces and dashes). iTunes `lookup?upc=` is the backup for barcodes. As in ADR-052, a refused search throws ("try again") and is never shown as "not listed".
  - *Filling in:* one match fills the form, several are listed (the chosen format first). Nothing saves until the form is. The year is the pressing's. Release type "Live" and the release's notes set the edition and details, without replacing ones typed by hand; an uploaded cover photo is kept.
  - *Stored:* `label` as "Harbor SD 3-500", the same shape as the sheet's Label / Catalog # column, plus `catalogNo`. Both were already in the rules, so no rules change. The scanned release's own tracklist is tried before the search by name.
  - *Not done:* the barcode itself isn't stored (needs a rules change). Real MusicBrainz/iTunes answers and a real camera are untested from the build sandbox; the decoder was tested end to end with a simulated camera.
- **ADR-055 (Original year and pressing year):** Owner idea, 2026-12-25: keep the original release year in the title and use the pressing's year. Kept both, but as two fields: a year inside the title breaks the duplicate warning.
  - *Model:* `year` is the album's original year, so existing records need no migration. New optional `pressYear` is when this copy was made. Supersedes ADR-054's "the year is the pressing's". It is written only when known, so ordinary saves keep working with older rules; saving a pressing year needs the new rules published.
  - *Shown:* "Title (1972)" with "2016 pressing" on the record page, and only the original when they match. Sorting, decades and lists use `albumYear` (original, else pressing).
  - *Scan:* the pressing's date fills Pressing year; one more MusicBrainz request (release-group `first-release-date`) fills Original year, never over a year typed meanwhile. iTunes' date is taken as the original.
  - *Sheet:* template and importer gain "Pressing Year"; "Release Year" means the original.
- **ADR-056 (Discogs, straight from the browser):** Owner request, 2026-12-25. Checked live: `api.discogs.com` allows calls from a web page but answers 401 without a token, single releases included. So each device connects with a free personal access token (Settings → Discogs). Replaces the Worker proxy of ADR-012/030 for metadata; prices are still not built.
  - *Token:* `localStorage` only, sent only to Discogs in a header. Never in code, Firestore or a URL. It can act on the owner's Discogs account, which is why it is per device and never shared through the collection.
  - *Order:* Discogs, then MusicBrainz and iTunes when there is no token, no match, or Discogs is busy. A refused token is named, with a link to reconnect. A failed search with nothing from the backups stays "try again".
  - *Matching:* Discogs treats catalog numbers loosely (SD-35003 for SD 3-500), so results must equal the typed number once spaces and dashes are dropped. Over 8 results gets a filter box.
  - *Picking one* reads the whole release: tracklist with per-track artists, colors into edition details, genres, large cover, `discogsReleaseId`. Original year is the master's year; a release with no master is its own original.
  - *Links:* a Discogs release link or `[r123]` in the same box opens that exact pressing.
  - *Credit (ADR-033):* "Data provided by Discogs" beside results, the filled form and the record page, plus the footer notice.
- **ADR-057 (Each tab answers one question):** Owner request, 2026-12-25: more distinct tabs, all fourteen brainstormed ideas together. Tabs: Home "Do I own this?", Shelf "What do we have?", Add "Put it on the shelf", Spin "What should we play?", Buy "What should I get next?". Bottom bar on phones and iPads, in the header from 900 px. Settings is an icon in the header, grouped Account / Connections / Data; signing out lives there.
  - *Home:* search is still local and offline (T-05). Scanning asks Discogs/MusicBrainz, then checks the shelf: "this pressing" only when the number names a single one, otherwise "this album". Record of the day is picked by hashing the date with record ids, so every device agrees and nothing is stored. The Buy next teaser left Home.
  - *Shelf:* filters live in the address; every bar on `/stats` links to the shelf filtered to it. "Colored" is read from edition details, vinyl only.
  - *Add:* four ways into one form (`?mode=search|type`, `?code=`). `/add/stack` keeps scans in `sessionStorage`; leaving the page stops all work, so nothing is added twice. Albums already owned are left unticked.
  - *Spin:* Pick for me (moods from genres, short side from track lengths, shown only when some record has the data), Rediscover moved from Buy, and `/spin/:id` full screen with a flip reminder. No reminder when any track on the side has no length.
  - *Buy:* wantlist at `accounts/{id}/wishlist`, shared by the household. Buying an album clears the wish for it; a wish for one pressing waits for that pressing. `/store` is scan, prices and wantlist in large type.
  - *Prices (ADR-028, 029):* `lowest_price` and `num_for_sale`, in this browser only, six hours at most. Wantlist prices load by themselves, one at a time; suggestions only when tapped, because each costs two lookups.
  - *Year in vinyl:* counted from `plays`, one read per play, only when opened. "Added" means added to Spindex, not bought.
  - *Rules:* the wantlist's fields are now listed and size-capped. The older rules accept them too.
- **ADR-058 (Check for update tells the truth):** The button said "latest version" after a few seconds, whatever was happening, and the collection code was mistaken for the version. The build now publishes `version.json` (never cached offline); the button compares it with this copy and says latest, newer, or couldn't check. In This device, "Collection" is now "Shelf ID", and both codes say what they are.
- **ADR-059 (Optional Connect Spotify) — amends ADR-041, builds on ADR-035:** Owner request, 2026-12-25, after a pros-and-cons talk. The login returns as an opt-in in Settings; the zip stays the base.
  - *Checked first (the ADR-035 rule), in Spotify's documentation on 2026-12-25:* `/me/albums` and `/me/top/{type}` are listed as still available to small apps; PKCE needs no secret; 5 users, owner on Premium; a login lasts 180 days; quota is per developer account. Not yet seen working with a real login.
  - *Policy shapes the feature:* Spotify forbids derived listening metrics and profiles from its content, and its own examples say not to store listening data. So this data is **never** mixed into the Buy ranking and never written to Firestore. It is a separate Spotify tab in Buy: saved albums, and the albums behind the top songs of the last 4 weeks, in Spotify's order, minus what is owned. Held in memory for up to an hour. Artwork is unmodified, links back, and is kept out of the offline image cache.
  - *Login:* Authorization Code with PKCE. Spotify returns to the site root with `?code=`, which `main.tsx` takes out of the address before drawing, because the router lives after the `#`. Only the login is stored, in this browser; signing out of Spindex or Disconnect deletes it.
  - *Client ID:* pasted in Settings, or set once in `spotifyApi.ts` for every device. It is public by design. The Client Secret is never used.
- **ADR-060 (Google sign-in without a pop-up on iPhone and iPad) — amends ADR-042, 048:** Owner report, 2026-12-25: Sync with Google leads nowhere on an iPad. Home Screen apps there often never hear back from `linkWithPopup`, and Settings never showed the sign-in error either.
  - *Decision:* on Apple touch devices, go to Google on the whole page (`response_type=id_token`), read the answer from the `#` before the router does, check state and nonce, then `linkWithCredential`. Syncing, joining by invite and the fallback sign-in screen all use it. Computers and Android keep the pop-up; Apple devices keep it as a second choice.
  - *Not `signInWithRedirect`:* Safari needs Firebase's helper page on the app's own domain, which GitHub Pages can't provide.
  - *Cost:* one console step (SETUP §2.6). The client ID is asked from Firebase at sign-in, so nothing is configured in the app.
  - *Settings:* "This account already has a shelf" is now a step in the card, not a browser dialog, and failures are shown there.
- **ADR-061 (Ready to hand to friends and family):** Owner note, 2026-12-25: Spindex will be shared with friends and family. An audit ran the real app as two people on separate devices against the Auth and Firestore emulators, with the real rules.
  - *Two ways to share:* the plain address gives someone their own private shelf; an invite gives them this one, with full edit and delete. Settings now says so and offers both.
  - *Found and fixed:* saving a record before a new shelf had its first label did nothing, silently; invites and labels used part of the email address or "Me" instead of the Google name; a pop-up that never answered locked the sign-in button; a failed label rename reported a good link as failed; an empty shelf never mentioned that you could sign in to an existing one; joining didn't say your own records step out of sight.
  - *Chat apps:* LINE, Facebook and Instagram open links in their own browser, where Google refuses sign-in. Shared links carry LINE's `openExternalBrowser=1`, and the sign-in screens say what to do elsewhere.
  - *Signing out* also removes the Discogs token and the Spotify login from the device.
  - *Spotify's 5-person limit* is for the whole app, so the card points everyone else to the zip upload and keeps the developer steps folded away.
- **ADR-062 (A welcome anyone can follow) — amends ADR-021:** Owner request, 2026-12-25: someone over 60 should be able to open the link, make an account and start their own shelf alone. The empty shelf is now a short sequence, one step on screen at a time, in large type: Home Screen (iPhone and iPad only), Google sign-in, first record.
  - *Home Screen first:* on Apple devices the installed app has its own storage, so a Safari login would not carry over.
  - *Sign-in is offered up front, never required:* "Skip for now" keeps ADR-042's no-sign-in start, and the backup reminder still appears at three records. Someone returning on a new device uses the same button and is offered their shelf.
  - *Two big choices* for the first record, scan or search; everything else sits under "Other ways to start".
- **ADR-063 (Second reviewer: what was taken from it) — amends ADR-038:** Owner decision, 2026-12-29: a second coding agent works on this repo through pull requests; its first (#2) brought `docs/CODE_REVIEW.md` and a new look. Each claim was checked against the code before it was accepted; the verdicts are at the top of that file.
  - *Look:* brass and ink instead of orange, framed shelf cards with two-line titles, a facts card. Corrected on the way in: light-theme accent darkened to pass 4.5:1, covers read out only on the record's own page, Settings headings and links inside sentences back to size.
  - *Switching shelves* counts records that arrived, retries a refused batch one by one, and keeps a CD next to its vinyl.
  - *Matching:* one rule (`titleFit`) decides whether a catalogue title is the same album. A sequel never lends its tracks or cover; a title typed in short still works.
  - *"Couldn't load" is never shown as an empty* wantlist or suggestion list.
  - *Pull requests* run the same tests as a deploy, without deploying.
- **ADR-064 (Updates apply themselves, but never over a form) — amends ADR-052:** The reviewer found that updates downloaded and then waited forever: with `injectRegister: false` the plugin doesn't add `skipWaiting`, and the `autoUpdate` client never asks for it. Confirmed on real builds: refreshing did nothing, only closing every tab did.
  - *Now:* the new version waits until no form, scan, import or sign-in is open and nobody is typing, plus three quiet seconds; then it takes over and the page reloads (`src/lib/updateHold.ts`).
  - *Copies already installed* can't be taught this, so `public/sw-takeover.js` asks each open page whether it handles updates. No answer means an old copy: take over at once, and it reloads itself. Can be deleted once every device has moved on.
  - *Not `skipWaiting` always:* it deletes the old version's files while an old page is still open, and the barcode scanner loads on demand.
- **ADR-065 (Content-Security-Policy):** The built page lists the sites it may talk to, so injected code can't send a Discogs or Spotify token elsewhere. Pictures may come from any https site, because covers can be added by link. A new service needs adding to `src/lib/csp.ts`, and checking on the built page: the dev server doesn't have the policy.
- **ADR-066 (Rules for strangers, and deleting an account) — amends ADR-048:** The app is heading for the public, so the rules now assume a modified client.
  - *Invites:* joining must use the link up. Before, only the app did that, so a modified client could leave a link working for others.
  - *Labels:* the shelf's owner manages them. Someone who joined may change only their own, and sign only themselves in to it. They can still add, edit and delete records: that is what sharing a shelf means, and the invite screen says so.
  - *Covers:* the same three kinds the app accepts. A record that already holds something else can still be edited.
  - *Removing someone* also removes their pointer to the shelf, and the app sends them back to their own.
  - *Settings → Delete my account* removes the shelf, everything in it and the login (`src/lib/deleteAccount.ts`). It deletes the account document first, because older rules refuse that, so nothing is half deleted.
  - *Not covered:* rules can't limit how many accounts or records a script makes. That needs App Check.
- **ADR-067 (Opening a shelf reads only what changed) — amends ADR-032:** All users share one free daily allowance, and every opening after a break read the whole shelf again. A device with a full copy now listens to its own copy, plus records whose `updatedAt` is newer, and asks the server for a count (`src/lib/shelfSync.ts`).
  - *Every write to a record must set `updatedAt`.* One that doesn't is invisible to other devices until the next full read.
  - *Deletions* show up only as a wrong count, checked on opening, on reconnecting and on returning to the app. A wrong count reads the whole shelf again. So a deletion on another device can take until then to appear.
  - *Full read anyway:* shelves under 30 records, more than 60 changes, a missing copy, or a week since the last one.
  - *The offline copy is never trimmed*, or a missing record would read as "you don't own this".
- **ADR-068 (Privacy page and downloading your records):** Both are expected of a public app. The page (`/privacy`, readable signed out) must stay true: change it when a service is added. The download uses the template's own columns, so it can be imported again.
- **ADR-069 (App Check, watching only for now):** The live site proves to Firebase that requests come from the app, using reCAPTCHA Enterprise (`src/lib/appCheck.ts`). The site key is public and tied to the domain; previews and tests run without it.
  - *Firebase's own provider waits forever* when Google's script is blocked or offline, and sign-in and the database wait with it. Ours gives up after 4 seconds, carries on without proof, and tries again later.
  - *Before enforcing:* requests without proof are refused then. That includes people whose browser blocks reCAPTCHA. Look at the share of verified requests in the console first, and test that a record saved offline survives a refused upload and goes up once there is proof.
  - *Quota:* 10,000 free checks a month, one per device each time its token runs out. Set the token's life to a day, not the default hour.
- **ADR-070 (Search forgives; feature freeze for the beta):** The owner froze the feature set on 2026-12-29: nothing new, make what exists dependable. First result: "Do I own this?" said a flat no to 21 of 39 ordinary ways of typing records on a test shelf ("rumors", "guns and roses", "acdc", a catalog number).
  - *Exact enough to say yes:* punctuation, "&"/"and", "4"/"IV", and catalog numbers (`src/lib/search.ts`). Home, Shelf and Spin share it.
  - *A guess is shown as a question:* spelling slips and initials (CSNY) appear under "Is it one of these?", never as "You own it".
  - *Owned under another name:* "Jimi Hendrix" on Spotify is "The Jimi Hendrix Experience" on the sleeve (`sameAct`), so Buy no longer suggests it. The titles must match too.
- **ADR-071 (Connect a service once) — amends ADR-056, 059:** Owner request, 2026-12-29. A Discogs token connected by someone signed in with Google is kept at `users/{uid}/private/services` and reaches their other devices (`src/lib/services.ts`). A guest's stays in the browser.
  - *Private to the person:* not on the shelf, so neither the shelf's owner nor anyone sharing it can read it. Whoever runs the Firebase project technically can; the card and the privacy page say so. Tokens saved under the old "this browser only" promise move only when the person taps "Use on all my devices".
  - *Disconnect* on one device disconnects all. Signing out clears only that device. Only answers from the server are applied, so an old offline copy can't bring a login back.
  - *Spotify's login stays per device:* renewing it on one device retires the other's copy. Its Client ID (public) travels, so another device connects with one tap.
  - *Needs new database rules.* With older ones, each device connects by itself as before.
- **ADR-072 (Scanning also updates what you have) — amends ADR-057, and the freeze of ADR-070:** Owner request, 2026-12-29. Scan a stack now does both: new records are added, ones already on the shelf get what their entry lacks (`src/lib/enrich.ts`). The same offer appears after a single scan on Home and in the Add form.
  - *Discogs by barcode wins:* "i would probably go with discog and compare the barcode for most accurate cover art and content" (owner). Then replacements start ticked, shown old → new, and a cover found by name gives way to the pressing's own. Matched any other way (MusicBrainz, a catalog number), replacing starts unticked. Blanks are always filled. "Reprise" → "Reprise MS 2038" counts as filling in. Never touched: artist, title, owner, notes, condition, plays, photos, generated art chosen on purpose, a chosen edition.
  - *A barcode can belong to several pressings.* Until one is picked, only what they all agree on is used (usually the album's year and the label).
  - *An entry for another pressing* is all or nothing and unticked: mixing two pressings describes neither.
  - *Which copy:* same pressing first, then the chosen owner's; still two, it asks. A CD on the shelf doesn't stop the LP being added.
  - *Cost:* up to three Discogs questions per record you own (search, release, original year).
- **ADR-073 (The station: a phone on its side at the turntable) — amends ADR-046, ADR-057:** Owner request, 2026-12-29. An old iPhone 13, always charging, in a landscape housing beside the turntable. "Make it practical." This lifts the freeze of ADR-070 for this screen only.
  - *One tap:* with Station mode on, tapping a cover logs the play and opens Now Playing, where **Undo play** stays for 15 s. Tapping the record that is already on shows it again and logs nothing. Without Station mode, Spin works as before.
  - *Now Playing:* fits one screen in landscape (`max-height: 500px`); only the tracklist scrolls. The current track is worked out from the track lengths and highlighted; no guess when a length is missing. The flip reminder is now a button that starts the next side. A CD gets a countdown too. The side survives an update's reload.
  - *Follows other devices:* a play logged on another device signed in to the same shelf opens on the station by itself. No extra reads: it uses the records the page already listens to. Only stations follow.
  - *Always on:* the picture moves a few pixels a minute. After 5 quiet minutes on the records page the screen goes nearly black with one small moving cover; the first tap only wakes it. A finished record returns to the records after 10 minutes (45 if a side is left, 90 with no lengths).
  - *Orientation:* the manifest said `portrait`; now `any`. Opening the app on a station goes straight to `/spin`.
  - *Next, not built:* showing what Spotify is playing when no record is on. Display only: the owner controls Spotify from their own phone.
  - *Untested:* a real iPhone (rotation, notch, keeping the screen on).
- **ADR-074 (The barcode reader always comes with the app) — amends ADR-054, ADR-064:** Owner report, 2027-01-01: on an iPhone the camera opened, then "The scanner could not load".
  - *Found:* the 1 MB reader was downloaded when the scanner opened. zxing-wasm remembers a failed load for as long as the page lives, so one dropped download broke scanning until the app was fully closed, even with signal back. Its helper file also changed name with every release, and the old one is a 404 once a new version is published.
  - *Now:* the helper is part of the main file and the reader is precached with the app (its name only changes when the library does). A failed start is tried twice, then offers **Try again**, which really starts over. Single bad frames are skipped. The camera is let go when reading can't start, and the reason is shown in small text.
  - *Not proven:* which of the two the owner's iPhone hit, or whether it was something else. The small text will say if it happens again.
- **ADR-075 (Picking the right pressing) — amends ADR-054, ADR-057, ADR-072:** Owner request, 2027-01-02: several pressings share a barcode, and one line in a dropdown wasn't enough to tell them apart.
  - *Chooser:* a full-screen page with big covers and only the facts that differ; shared facts are said once. Buttons narrow by country, year and color. "Look closer" shows every Discogs photo with zoom, release date, pressing plant, run-out codes and notes. Typing some of the run-out letters finds the match. Used by Scan a stack, Home's scan and the Add form.
  - *Cost:* one Discogs question per pressing looked at, 1.2 s apart after the first four (their limit is 60 a minute), kept until the app closes. The one picked isn't asked for again.
  - *"I can't tell":* saves only what all of them share. **Fixed with it:** a new record left unpicked used to be saved as the first pressing in the list.
  - *The pile* is grouped by what it needs: pick, update, add, not found, already complete. "One by one" goes through all the unclear ones. Changes are a list, with the old and new cover side by side.
  - *Your own copies:* two of one album are shown with cover, label, owner and notes.
  - *Photos looked at here aren't kept offline* (`referrerPolicy="no-referrer"` marks them for the service worker), or they would push out the shelf's covers.
  - *Untested:* real Discogs answers for photos and run-outs. The sandbox has no token; tests use their documented shape.

---

## Status
**Spec v2.0 approved for build.** Milestone 1 (T-01A, T-01B, T-02 → T-05) is unaffected by every finding in this audit — a direct vindication of the shippable-milestones-first principle. The deferred work is the work that broke.

## Open Questions (deferred, not blocking)
- Collection browse/sort/search UX at 500+ records, given the ADR-032 read-performance risk
- Whether the ADR-027 collection-derived recommender produces a signal worth shipping — *largely answered by ADR-036: listening data is the primary signal, collection clustering the fallback*
- Which Spotify endpoints survive in Development Mode as of build time (T-17)
- User-uploaded photos via Cloudflare R2 (ADR-024)

## Key learnings
- **Zero-cost as a design filter held under pressure.** It correctly rejected Firebase Blaze, and it correctly rejected Spotify Premium when the same trade-off returned in disguise as a feature dependency. *Refinement (ADR-035):* the filter is about **incremental** cost. A subscription the owner already pays for their own use is not a new cost, as long as the feature degrades cleanly if it lapses.
- **Verify third-party API assumptions before writing acceptance criteria.** Four tickets and seven ADRs were built on Spotify behaviour that had already changed, and on a Discogs price range that never existed. The specs were internally consistent and externally wrong.
- **Seams earn their keep.** `PriceSource` absorbed a complete change in available data without touching call sites. `TasteSource` did not, because an interface is only a seam if something can implement it.
