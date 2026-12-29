# Spindex — Technical Specification v2.0

**Status:** Approved for build
**Supersedes:** v1.0 (2026-08-05). See §10 for what changed and why.
**Source:** Grilling session + external API audit. 33 resolved ADRs (see CONTEXT.md)
**Repository state:** Greenfield — repo exists with LICENSE only

---

## 1. Product Definition

Spindex is a **personal** PWA for logging the owner's physical record collection (ADR-039: one user; household members are schema-only until needed). Its primary job is answering *"what do I own?"* — including while standing in a record store with bad signal. A wishlist and Discogs-sourced valuation orbit that core.

**Non-goals for v1:** recommendations, reading *other people's* Spotify libraries, social features, marketplace transactions, pressing-level cataloging, barcode scanning, user-uploaded photos, LLM-generated content.

### Naming
Project name **Spindex**. Vinyl-first, format-aware.

### Design constraint that governs everything
**Zero cost. No card on file.** Every architectural choice below is downstream of this. Any proposal that requires a paid tier is out of scope by definition, not by preference. This constraint eliminated one entire feature area in August 2026 (see §9), which returned in narrower form in December 2026 once it was shown to add no incremental cost (§4.5, ADR-035). The test is **incremental** cost: a subscription the owner already pays for personally is not a new cost, provided the feature degrades cleanly if it lapses.

---

## 2. Architecture

> **Superseded in part by ADR-056:** there is no Cloudflare Worker. The browser calls Discogs directly with a personal token kept on the device. Worker references below are history.

```
┌─────────────────────┐
│  PWA (GitHub Pages) │  ← app shell + service worker + offline cache
│  React + Firestore  │
│  client SDK         │
└──────────┬──────────┘
           │
    ┌──────┴───────┐
    │              │
    ▼              ▼
┌─────────┐  ┌──────────────────────┐
│Firestore│  │ Cloudflare Worker    │  ← holds ALL secrets
│ (Spark) │  │  • /api/discogs/*    │
│         │  │  • queue + backoff   │
│ Auth    │  │                      │
└─────────┘  └──────────┬───────────┘
     ▲                  │
     └──────────────────┘
       Worker writes via Firestore REST
       (service-account JWT, RS256, Web Crypto)
```

No cron job in v1. The nightly scheduled work existed to serve recommendations and batch price refresh; both are gone (§4.4, §4.6). Cron Triggers remain available on the free tier if v2 needs them.

### Engineering seams
Two boundaries that must stay clean, because each is where a paid dependency would otherwise leak in:

1. **`PriceSource` interface** — `getPrice(releaseId) → {low, numForSale, currency, source, asOf}`. v1 implementation reads the Discogs release aggregate. Swappable later without touching call sites. *This seam has already paid for itself once: the v1.0 spec assumed a low–median range that turned out not to exist, and the interface absorbed the change.*
2. **`Recommender` interface** — `generate(memberId) → Suggestion[]`. **No v1 implementation.** Declared but dormant; see §9. Do not build against it in v1.

**`TasteSource` is deleted.** v1.0 declared it with two Spotify implementations, both of which are now impossible. An interface with no viable implementation is not a seam, it is a placeholder, and it should not survive into the codebase.

### Why not Firebase Cloud Functions
Spark plan blocks outbound network calls and scheduled functions. Outbound calls are a hard requirement. Cloudflare Workers supplies this free with no card. This is the single largest architectural consequence of the zero-cost constraint.

---

## 3. Data Model (Firestore)

```
accounts/{accountId}
  ├─ name, createdAt, ownerAuthUid
  ├─ members/{memberId}
  │    name, color, authUid (nullable — v1 members are labels, not logins)
  ├─ records/{recordId}
  └─ wishlist/{wishlistItemId}

cache/releases/{discogsReleaseId}      ← global, CC0 metadata, long-lived
cache/prices/{discogsReleaseId}        ← global, TTL 6h (contractual, see §5)
```

`suggestions` and `tasteProfiles` are **not created in v1**. They return with the v2 recommender.

### `records`
| Field | Type | Notes |
|---|---|---|
| `artist` | string | denormalized for offline search |
| `title` | string | |
| `year` | number? | null when unknown — better than a guessed year |
| `format` | enum | `vinyl` \| `cd` \| `cassette` — v1 writes `vinyl` |
| `coverUrl` | string | Discogs-hosted URL, never a stored file. Treat as refetchable, not permanent (§4.6) |
| `discogsReleaseId` | string? | null for manual entries |
| `condition` | enum? | Goldmine: `M`\|`NM`\|`VG+`\|`VG`\|`G+`\|`G`\|`P` |
| `conditionMedia` | enum? | v1 writes the single condition value here |
| `conditionSleeve` | enum? | reserved for v2 split grading |
| `ownerMemberId` | string | FK → members |
| `pricePaid` | number? | |
| `purchaseDate` | timestamp? | |
| `notes` | string? | |
| `userPhotoUrls` | string[]? | reserved — deferred feature |
| `promotedFromWishlistAt` | timestamp? | |
| `label`, `catalogNo`, `matrix` | string? | reserved for v2 pressing detail |
| `genres`, `styles` | string[]? | **reserved — feeds the v2 collection-derived recommender.** Populate from Discogs when available; never required |

### `wishlist`
Shares `artist`, `title`, `year`, `format`, `coverUrl`, `discogsReleaseId`, `ownerMemberId`. Adds `targetPrice`, `priority`, `foundAtNotes`, `addedAt`.

`sourceSuggestionId` is **removed** from v1 — nothing generates suggestions. It returns with the v2 recommender.

---

## 4. Feature Specifications

### 4.1 Collection logging
- **Entry:** Discogs search (primary) + manual entry (fallback). Manual entry must be reachable in one tap from the search screen, and is the automatic fallback when offline.
- **Granularity:** album-level. Pressing fields exist in schema but are not collected or displayed in v1.
- **Condition:** single field, Goldmine scale, with an inline expandable legend defining each grade. Most users do not know this scale; the legend is a v1 requirement, not polish.
- **Ownership:** every record carries `ownerMemberId`. Members are created and named within the account; they cannot log in independently in v1.

### 4.2 Offline behavior — **core requirement, not polish**
Driving scenario: user is in a record store with one bar of signal, holding a record, checking for a duplicate.
- Firestore persistent local cache enabled via `initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})})`. The legacy `enableIndexedDbPersistence` is deprecated — do not use it.
- **Supported browsers: Chrome, Safari, Firefox only.** Firestore web persistence does not support others. Detect and warn rather than failing silently.
- Service worker caches app shell and cover art.
- Duplicate check must work with zero connectivity.
- Adding a record offline queues the write for sync.
- Discogs search degrades gracefully to manual entry with a clear offline indicator.

**Known performance risk:** `persistentLocalCache` has been measured substantially slower than the deprecated API for cache reads. The 500-record browse target must be validated against the real cache, not an in-memory fixture.

### 4.3 Wishlist
- Separate top-level collection, not a flag on records.
- **Promote-to-owned** is first-class: copies shared fields, prompts for condition / price paid / date, deletes the wishlist item, stamps `promotedFromWishlistAt`.

### 4.4 Recommendations — **deferred to v2**
Not built in v1. The v1.0 design derived recommendations from Spotify taste data, which was cut in August 2026 (§9). *Amended December 2026:* listening data is available again via §4.5, so the v2 recommender's **primary input is listening data** and its first output is "played a lot, not on your shelf" (T-20). Collection-derived clustering (below) is the fallback for members with no listening data.

**v2 direction (decided, not scheduled):** derive suggestions from the collection itself — cluster on artists, labels, genres, and styles already present, using Discogs metadata the app already fetches. No external taste source, no user linking step, works from the first record added. The `genres`/`styles` reserved fields exist to make this possible without re-fetching.

### 4.5 Spotify — **reinstated, household only** (ADR-035, 036, 037)
Three independent pieces, each useful alone:

| Piece | Needs | Gives | Ticket |
|---|---|---|---|
| **Listen on Spotify** link | nothing | Open the album in Spotify from record detail | T-16 ✅ |
| **Connect Spotify** (PKCE) | Optional; owner on Premium, up to 5 people | Saved albums and recent top albums not on the shelf, never stored (ADR-059) | T-17, T-18 |
| **Streaming-history import** | Nothing but the member's own Spotify data export | Years of plays per album, parsed on-device | T-19 |

- **No Worker involvement.** PKCE needs no client secret; Spotify calls go browser → `api.spotify.com`. The import makes no network calls at all.
- **Tokens never leave the device.** Firestore stores only aggregates: `accounts/{accountId}/listening/{memberId}` (shape in T-19).
- **Import from the owner's Google Sheet** (CSV/paste, on-device) is the main way records get in — ADR-040, T-22.
- **Degrades to absent.** If the link fails (Premium lapsed, token revoked, member not allowlisted), Spotify surfaces disappear and the rest of the app is untouched.
- **Still impossible, still out:** reading any playlist or library the member does not own (§9 point 1).

### 4.6 Valuation
- Displays Discogs **`lowest_price` and `num_for_sale`** as a single figure: *"From $12.50 · 8 for sale."*
- **Not a range.** The API exposes only these two aggregates. The endpoint that returned a listing distribution was restricted to Discogs' own apps years ago.
- Labeled explicitly as *asking price, excludes shipping, not a sale price*. The caveat is visible wherever a value renders — not in a tooltip.
- `lowest_price` is known to be unreliable on some releases. Do not present it as an appraisal.
- Collection value = sum of cached lowest prices, shown alongside cost basis (sum of `pricePaid`), visually distinct.
- `price_suggestions` is **rejected**: it requires seller settings on the authenticating account, and it is Restricted Data that may not be transferred to third parties — which is what serving it to app users would be.
- Cover art: `coverUrl` must come from an authenticated API response, but the image itself resolves without auth. Discogs has changed image URL formats before and broken dependent apps. Store a placeholder fallback and treat `coverUrl` as refetchable.

### 4.7 First-run
Empty state prompts **3 records first**, then surfaces the duplicate-check entry point. No taste-import step exists.

---

## 5. Rate Limiting, Caching & Attribution

### Rate limits
**Discogs throttles by source IP** — 60/min authenticated, 25/min unauthenticated — on a moving 60-second average, *not per token*. The v1.0 spec had this wrong.

Consequence: **Cloudflare Workers do not give you a stable egress IP.** You share Cloudflare's outbound pool, so you can neither predict your effective ceiling nor guarantee you caused a given 429. Treat 429 as a normal operating condition.

- Worker-side request queue serializes Discogs calls and reads `X-Discogs-Ratelimit*` response headers.
- Exponential backoff on 429.
- A unique `User-Agent` identifying the application is **mandatory** on every request.

### Caching — contractual, not just an optimization
The Discogs API Terms state you may not display Content more than **six hours** older than what is on Discogs' own site, and may not cache Content longer than necessary to serve your users. Cache policy must therefore split by data class:

| Data | Class | Policy |
|---|---|---|
| Release titles, tracklists, formats, credits, artists, labels, barcodes | **CC0** | Long-lived cache. Permitted because CC0 grants unrestricted downstream use of this specific data |
| `lowest_price`, `num_for_sale`, anything marketplace | **Restricted** | **6h TTL maximum.** Fetch on demand |

This kills batch price refresh: a nightly job leaves prices up to 24h stale at display time, which the 6h rule forbids.

Cache is global (not per-account) so popular albums are fetched once for all users.

### Attribution — mandatory, non-negotiable
Two notices are contractually required:

1. Somewhere prominent (app footer, about page, or terms): *"This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC."*
2. Directly next to **any** data from the API: *"Data provided by Discogs"*, hyperlinked to the discogs.com page containing that data. **The link must not use `nofollow`.**

Requirement 2 constrains UI layout on the search results, record detail, and valuation views. It is a v1 acceptance criterion, not polish.

---

## 6. Zero-Cost Operating Envelope

| Component | Tier | Limits | Traps |
|---|---|---|---|
| Firestore | Spark | 50k reads / 20k writes / day, 1GB | — |
| Firebase Auth | Free | — | **Phone auth bills. Email + Google only** |
| Cloudflare Workers | Free | 100k req/day **and 1,000 req/min** | **50 subrequests, 10ms CPU, 128MB, 6 simultaneous outgoing connections per invocation** |
| Cron Triggers | Free | 5 per account | Unused in v1 |
| GitHub Pages | Free | — | **No custom domain** |
| Discogs API | Free | 60 req/min **per source IP** | Shared, unstable IP from Workers. Discogs reserves the right to charge in future |
| File storage | **NONE** | — | **Firebase Storage requires Blaze on new projects** |

**Hard rule:** no file uploads in v1. Cover art referenced by Discogs URL only.

**Standing risk:** Discogs explicitly reserves the right to charge for API access in future. Fallback is the monthly CC0 data dumps at `data.discogs.com` — but at multi-GB they do not fit Firestore's 1GB Spark limit, so this would require rearchitecting storage. Logged, not solved.

---

## 7. Build Order

1. **T-01A** App scaffold: Vite + React + TS, Vitest, env config
2. **T-01B** PWA manifest + service worker + GitHub Actions → Pages
3. **T-02** Firebase project, Auth (Google + email), Firestore rules scoped by `accountId`, members CRUD
4. **T-03** Manual record entry + collection browse
5. **T-04** Condition field + Goldmine legend
6. **T-05** Offline persistence + duplicate check
7. **T-06** Cloudflare Worker: Firestore JWT signing
8. **T-07** Discogs proxy, queue/backoff, split-policy cache
9. **T-08** Discogs search entry
10. **T-09** Wishlist + promote-to-owned
11. **T-13** Price display + collection valuation
12. **T-15** Discogs attribution compliance

Steps 1–6 constitute a genuinely useful standalone app. Ship them before touching step 7.

---

## 8. Deferred to v2
Collection-derived recommendations (§4.4) · barcode scanning · Discogs bulk collection import · pressing-level detail · media/sleeve split grading · LLM recommendation explanations · user-uploaded photos · price alerting · custom domain

---

## 9. Removed from scope: streaming integration

Spotify restructured Developer Mode in February 2026. Three independent changes each individually break the v1.0 design:

1. **Playlist contents are returned only for playlists the authenticated user owns or collaborates on.** For any other playlist, only metadata comes back and the items field is absent. Public-playlist-URL ingestion — the *primary*, uncapped, no-OAuth path in ADR-002 — cannot obtain tracks.
2. **Development Mode requires the app owner to hold an active Spotify Premium subscription.** If it lapses, the app stops working. This is a recurring card-on-file cost and a direct violation of the governing constraint.
3. **The user cap fell from 25 to 5.** Extended Quota requires a registered business with 250k+ monthly active users.

Also removed in the same migration: `GET /users/{id}/playlists`, batch fetch endpoints (`GET /albums?ids=` etc.), and search `limit` capped at 10 instead of 50 — the latter two of which would have multiplied subrequest count against the 50-per-invocation Worker ceiling.

No alternative streaming source is being adopted. Last.fm and ListenBrainz were considered and declined for v1 — see ADR-027.

---

**Amended 2026-12-13 (ADR-035):** points 2 and 3 do not bind this project. The owner already pays for Premium personally, so the incremental cost is zero; and a household app has at most a handful of members. Point 1 still holds. Spotify returns for members' **own** libraries only — see §4.5.

## 10. Changes from v1.0

| Area | v1.0 | v2.0 | Cause |
|---|---|---|---|
| Spotify | Primary taste source | Removed entirely | Feb 2026 Dev Mode changes |
| Recommendations | v1 feature, 4 tickets | Deferred to v2, collection-derived | No zero-cost taste input |
| `TasteSource` seam | Declared, 2 impls | Deleted | No viable implementation |
| Price display | Low–median range | `lowest_price` + `num_for_sale` | Range endpoint restricted to Discogs' own apps |
| Price cache | 24h, nightly cron | 6h, on demand | API Terms 6-hour rule |
| Release cache | Permanent | Long-lived, justified by CC0 | API Terms caching rule |
| Discogs rate limit | Per token | **Per source IP** | Corrected from docs |
| Attribution | Absent | Two mandatory notices | API Terms |
| Offline API | `enableIndexedDbPersistence` | `persistentLocalCache` | Deprecated |
| Worker limits | Subrequests only | + CPU, req/min, connections | Cloudflare docs |
| T-01 | One ticket, 6 concerns | Split T-01A / T-01B | Single point of stall |
| Spotify (Dec 2026) | Removed | Household-only: link + export import + listen link | Owner's Premium is a sunk cost (ADR-035) |
| Presentation | Unspecified | Generated sleeves, design tokens (ADR-038) | Visual quality is a requirement |

## 11. Unresolved
- Collection browse/sort/search UX at 500+ records, given the `persistentLocalCache` read-performance risk
- Whether the v2 collection-derived recommender produces a signal strong enough to be worth shipping
