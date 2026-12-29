# Spindex code review

**Reviewed:** `main` at `1d7870c` (29 December 2026)  
**Scope:** architecture, correctness, offline/PWA, Firebase sync, security, performance, accessibility, type safety, testing, dependencies, build/deploy  
**Method:** full read of app source, Firestore rules, PWA/Vite config, CI, and docs; unit tests (`npm test`, 186 passing); production `npm audit --omit=dev`; local run against Firebase Auth + Firestore emulators with sample records

This review records findings. The accompanying pull request refreshes the UI only. Larger non-UI fixes stay here as recommendations.

Severity:

| Level | Meaning |
|---|---|
| **Critical** | Data loss, auth bypass, or a public deploy that cannot be trusted |
| **High** | Realistic bug or exposure that can lose records, leak a token, or hide the shelf |
| **Medium** | Wrong data, silent failure, or a gap that bites in normal use |
| **Low** | Polish, docs drift, defense in depth |

---

## Status (verdicts, 29 December 2026, ADR-063)

| Finding | Verdict |
|---|---|
| H1, H4, H5, H6, H7, M1, M2, M9, M11, M12, M15, M16, L1, L4, L6, L7, L8, L10 | **Fixed** (L1: ADR-064, L4: ADR-065) |
| M10 | **Fixed in part:** editions are filled in again after switching shelves. The restart is harmless; misses are remembered. |
| M17 | **Fixed in part:** tests for the merge, title matching, shelf search, record page and import preview. Add, Buy and Spin are still open. |
| H9 | **Fixed in part:** `react-router`, `websocket-driver` and `protobufjs` updated. `@grpc/grpc-js` needs Firebase 13; it is the Node build and does not ship to the browser. |
| M3, M4, M18, L2, L3, L5, L9, L12 | **Open:** worth doing, small effect today. |
| M5, M6, M14 | **Fixed** (ADR-066), once the owner publishes the rules. M5: list items are still only counted. M14: people who joined can still delete records, by design. |
| H2 | **Accepted risk:** App Check needs reCAPTCHA set up by the owner. **Needed before a public launch.** |
| H3, M8, L4 | **Accepted risk:** ADR-056 chose per-device tokens, removed on sign-out. The CSP (ADR-065) limits where a token could be sent. |
| H8 | **Declined:** fewer cached covers means blank sleeves in a shop. Storage is requested as persistent, and the cover cache is purged first on a quota error. |
| M7 | **Declined for now:** clearing the cache on sign-out can also drop saves that haven't been sent yet. |
| M13, L11 | **No action needed**, as the finding itself says. |

---

## Summary

Spindex is a carefully constrained offline-first PWA. Firestore rules are deny-by-default, Discogs and Spotify secrets stay on the device, writes are fire-and-forget so a shop with no signal still works, and the library tests are strong. The main risks are around **account merge**, **anonymous quota**, **token storage**, **silent listener failures**, and **import/matching heuristics** that can mis-file a record.

No committed secrets, no `dangerouslySetInnerHTML`, and no rules hole that lets a stranger read another person’s shelf were found.

Top items to fix first:

1. **High** — `copyIntoAccount` reports success before batches finish (`src/lib/accounts.ts` 308–317).
2. **High** — Public anonymous bootstrap can burn Spark quota (`src/lib/AuthContext.tsx` 123–146).
3. **High** — Discogs personal access token lives in `localStorage` (`src/lib/discogs.ts` 25–58).
4. **High** — Wantlist and listening listeners treat errors as empty data (`src/lib/wantsStore.ts` 71, `src/lib/listeningStore.ts` 65).
5. **High** — Import owner/edition matching is too loose (`src/lib/importSheet.ts` 161–168, `src/lib/records.ts` 64–71).
6. **High** — Tracklist album match treats sequels as the same album (`src/lib/tracklist.ts` 337–341).

---

## Architecture

The live app is a Vite + React 19 PWA on GitHub Pages, talking to Firebase Auth and Firestore from the browser. Hash routing plus `base: '/spindex/'` is the right fit for Pages. Offline browse uses Firestore `persistentLocalCache`; the service worker caches the shell and cover images.

The written spec (`docs/SPEC.md` §2, `docs/SETUP.md` §§4–5) still describes a Cloudflare Worker holding Discogs consumer secrets. ADR-056 moved Discogs into the browser with a per-device personal token. That is a coherent product choice, but the setup guide and spec diagrams are now misleading.

Household sharing (ADR-048) sits on top of a schema that started as one uid = one account. Rules encode that well: owner checks short-circuit, invitees need an `access/{uid}` document, and account deletion is refused so subcollections cannot be orphaned.

**What is working well**

- One records listener for the whole app (`src/lib/recordsStore.ts` 208–257), so navigation does not flash empty.
- Offline writes are intentionally not awaited (`src/lib/recordsStore.ts` 26–32).
- Hash router and `version.json` kept out of the precache (`vite.config.ts` 15–18, 72; `src/lib/pwa.ts` 41–43).
- Cover lookup distinguishes a hard miss from a network refusal (`src/lib/coverLookup.ts`).

---

## Critical

No critical finding. A stranger cannot read or wipe another account through the published rules, and no private key is in the repo.

---

## High

### H1. Account merge reports records copied before the writes finish

**Where:** `src/lib/accounts.ts` 308–317; callers `src/lib/AuthContext.tsx` 226–230, `src/lib/useGoogleSync.ts`

```308:317:src/lib/accounts.ts
    void batch
      .commit()
      .catch((err) =>
        reportSyncError(
          'Some records from this device could not be copied. Please try again.',
          err,
        ),
      )
  }
  return items.length
```

`copyIntoAccount` fires `batch.commit()` and immediately returns `items.length`. The Google-switch UI can say the shelf was moved even if a later commit fails (permission-denied, dropped network). After the switch, the anonymous account is no longer the one on screen, so those records are easy to lose.

**Fix:** `await` every `batch.commit()`, return only after success, and report a partial count if a later batch fails.

---

### H2. Silent anonymous sign-in plus account bootstrap is an open Spark quota drain

**Where:** `src/lib/AuthContext.tsx` 123–146; `src/lib/accounts.ts` 154–172

Every first visit calls `signInAnonymously`, then `ensureAccount`, which writes an account document and a member. The Firebase web API key is public by design. There is no App Check. A script hitting the public Pages URL can create accounts until the Spark daily write/read ceiling is gone, which takes the real owner’s shelf offline for the rest of the day.

**Fix:** Enable Firebase App Check, and/or defer `ensureAccount` until the first real save. Keep anonymous auth (ADR-042), but stop paying two writes for every crawler.

---

### H3. Discogs personal access token is a bearer secret in `localStorage`

**Where:** `src/lib/discogs.ts` 25–58; `src/components/DiscogsCard.tsx`

The token is checked against `/oauth/identity`, stored as JSON under `spindex.discogs`, and sent only to `api.discogs.com` in an `Authorization` header (good). A personal token can act on the owner’s Discogs account. Any XSS, malicious extension, or shared browser profile can read it. ADR-056 accepts this; the older Worker design existed specifically so a user token would not sit in the client.

**Fix:** Prefer a read-only proxy again if the app is shared with friends and family (ADR-061). If the token must stay client-side, keep it in memory or `sessionStorage` where the UX allows, and add a Content-Security-Policy so a future XSS cannot exfiltrate it as easily.

---

### H4. Wantlist and listening snapshot errors look like empty collections

**Where:** `src/lib/wantsStore.ts` 71; `src/lib/listeningStore.ts` 65

```71:71:src/lib/wantsStore.ts
      () => setState({ wants: [], loading: false }),
```

`recordsStore` surfaces “Could not load your collection.” Wantlist and listening listeners clear the list and set `loading: false` with no error. A permission-denied (stale rules) or a broken cache read shows “nothing here,” which is the wrong answer in a shop.

**Fix:** Mirror `recordsStore`: keep the last good snapshot when possible, set an error, and use the same permission-denied “rules are likely out of date” copy.

---

### H5. Sheet import can assign the wrong owner from a note

**Where:** `src/lib/importSheet.ts` 161–168

```161:168:src/lib/importSheet.ts
export function suggestOwner(note: string, members: Member[], defaultMemberId: string): string {
  const words = matchKey(note)
  for (const m of members) {
    if (m.id === defaultMemberId) continue
    const name = matchKey(m.name)
    if (name && new RegExp(`(^| )${name}`).test(words)) return m.id
  }
```

`(^| )sam` matches “samurai soundtrack”; `(^| )ann` matches “anniversary gift”. Names are not regex-escaped. The preview is editable, but a bulk import of a household sheet can silently file records under the wrong label.

**Fix:** Escape the name, require a word boundary after it, and add a regression test for short names.

---

### H6. Spreadsheet edition parsing matches substrings

**Where:** `src/lib/records.ts` 64–71; used from `src/lib/importSheet.ts` 225–233

```64:71:src/lib/records.ts
export function parseEdition(raw: string): Edition | null {
  const v = raw.trim().toLowerCase()
  if (!v || v === 'standard' || v === 'regular' || v === 'normal') return 'standard'
  if (/live/.test(v)) return 'live'
  if (/exclusive|excl|shop|store|indie|rsd|record store day/.test(v)) return 'exclusive'
  if (/limited|ltd|numbered/.test(v)) return 'limited'
```

“Olive green” becomes live, “Restored …” becomes exclusive (`store`), “Unlimited” becomes limited. A blank Edition cell with variant text takes this path with no warning. `detectEdition` already uses `\blive\b`.

**Fix:** Use the same word-boundary rules as `detectEdition` / `editionFromRecord`, and warn when edition is inferred from variant text.

---

### H7. Automatic tracklists can attach a sequel’s tracks

**Where:** `src/lib/tracklist.ts` 337–341

```337:341:src/lib/tracklist.ts
const sameAlbum = (a: string, b: string) => {
  const x = matchKey(a)
  const y = matchKey(b)
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)
}
```

“Led Zeppelin” matches “Led Zeppelin II”. Listening already has the correct rule in `sameAlbumTitle` (`src/lib/listening.ts` 233–238): a longer title matches only when the extra words name an edition. Auto-fill on add/edit can store the wrong tracklist, and Home search matches tracks (ADR-047).

**Fix:** Reuse `sameAlbumTitle` after `coreTitle`. Add a sequel rejection test.

---

### H8. Opaque cover caching can evict the offline shelf

**Where:** `vite.config.ts` 71–88; `src/lib/firebase.ts` 44–46

The service worker CacheFirst-caches up to 300 cross-origin covers. Chrome charges opaque responses against origin quota at about 7 MB each. That quota is shared with Firestore’s IndexedDB copy (default ~40 MB). Uploaded data-URL covers (up to ~180 KB each, ADR-044) add more pressure. Quota eviction of Firestore cache is a direct hit on “Do I own this?” with no signal.

**Fix:** Cut `maxEntries` sharply, or stop caching cross-origin images in the service worker and rely on the HTTP cache. Consider raising Firestore `cacheSizeBytes`.

---

### H9. Production dependency advisories

**Where:** `package.json`; `npm audit --omit=dev`

Production audit reported 8 issues (1 critical, 5 high, 2 moderate), including:

- `react-router` / `react-router-dom` 7.18.2 — several advisories; `npm audit fix` offers a non-major bump.
- `firebase` 12.x pulling `@grpc/grpc-js` (high) — the suggested fix is a breaking downgrade to firebase 13.5.1 in the audit output, which looks like a stale advisory path; treat as “upgrade firebase when a patched 12.x/13.x is available,” not a blind `--force`.
- `websocket-driver` (critical) via `firebase` → `@firebase/database` → `faye-websocket`. The app does not use Realtime Database; the package is still in the client dependency tree.

Dev-only tooling (`firebase-tools`, jsdom, vitest) adds many more advisories that do not ship to Pages.

**Fix:** Bump `react-router-dom` to a patched 7.x. Re-run audit after. Avoid `npm audit fix --force` without reading the firebase changelog.

---

## Medium

### M1. Device merge drops a CD when the vinyl is already on the target shelf

**Where:** `src/lib/accounts.ts` 287–294

Dedupe is artist + title only. Import correctly treats vinyl and CD as different copies (`src/lib/importSheet.ts`). Linking Google or copying from a second device can drop the CD.

**Fix:** Include `format ?? 'vinyl'` in the dedupe key.

---

### M2. Cover picker has the same sequel prefix match

**Where:** `src/lib/covers.ts` 126–129

Score 2 accepts `ct.startsWith(t) || t.startsWith(ct)`. A sequel can win when no exact title exists. Wrong art is less severe than a wrong tracklist.

**Fix:** Same edition-aware title equality as listening.

---

### M3. Sheet import never fills `catalogNo`

**Where:** `src/lib/importSheet.ts` 254–269

“Label / Catalog #” is stored only in `label`. Pressing match (`src/lib/shelf.ts`) looks at `catalogNo`, so imported copies will not match a later scan by catalog number. Artist/title still works.

**Fix:** Parse a catalog number into `extras.catalogNo` when the cell has one.

---

### M4. Firestore documents are cast, not normalized

**Where:** `src/lib/recordsStore.ts` 233; `src/lib/wantsStore.ts` 36, 43, 65; `src/lib/listeningStore.ts` 61; `src/lib/useMembers.ts` 32; `src/lib/accounts.ts` 104; `src/lib/recordsStore.ts` 139

`strict: true` does not help after `as CollectionRecord`. `loadPlays` calls `(v.playedAt as Timestamp).toDate()` and will throw if the field is missing. A partial or older document can break a page.

**Fix:** Small readers that default `format`, `tracks`, and timestamps. Guard `playedAt` before `toDate()`.

---

### M5. Rules accept any `coverUrl` string the client would reject

**Where:** `firestore.rules` 70; client allowlist `src/lib/records.ts` 499–504; `src/lib/recordsStore.ts` 94–98

The client allows `generated`, `https://…`, or a short `data:image/…` URL. Rules only cap length at 180,000. `setCover` writes lookup results without `acceptableCover`. `genres`, `styles`, `tracks`, and `userPhotoUrls` are size-capped lists with no per-item shape.

A collaborator already has full write by design (ADR-048). The gap still lets a raw SDK write store odd schemes or oversized junk.

**Fix:** Mirror `acceptableCover` in rules; validate list items; run `setCover` through the same allowlist.

---

### M6. `users/{uid}.accountId` can point at any account, and revoke leaves it behind

**Where:** `firestore.rules` 220–226; `src/lib/accounts.ts` 46–52, 132–138

A Google user can write any `accountId`. Access still requires `access/{uid}`, so this is not a read bypass. After the owner removes someone, `users/{uid}` is not deleted, so `resolveAccountId` keeps returning the shared shelf. Combined with the persistent cache (H-adjacent, see M7), the client stays confused.

**Fix:** Require `exists(access/$(uid))` for that account on write. On remove, delete the member’s `users/{uid}` pointer.

---

### M7. Persistent Firestore cache is not cleared on sign-out or revoke

**Where:** `src/lib/firebase.ts` 44–46; `src/lib/AuthContext.tsx` 183–189; `src/lib/accounts.ts` 132–138

ADR-032 declined a “trusted device” prompt because a record collection was judged not sensitive. The app is now shared with friends and family (ADR-061). After sign-out or removal, IndexedDB can still hold the previous shelf until the browser evicts it.

**Fix:** On sign-out, leave, and access loss, clear persistence (or the previous account’s cached docs).

---

### M8. Spotify tokens also sit in `localStorage`

**Where:** `src/lib/spotifyApi.ts`

PKCE is done correctly (S256, state, verifier, TTL, no client secret). Access and refresh tokens remain in `spindex.spotify` with `user-library-read` and `user-top-read`. Impact is smaller than the Discogs token, same storage class.

**Fix:** Same as H3: treat as a bearer secret; clear on every logout path (already done on Spindex sign-out).

---

### M9. `persistenceSupported` user-agent check is wrong in both directions

**Where:** `src/lib/firebase.ts` 52–53

```52:53:src/lib/firebase.ts
export function persistenceSupported(userAgent = navigator.userAgent): boolean {
  return /chrome|crios|safari|firefox|fxios/i.test(userAgent) && !/edg\/|opr\//i.test(userAgent)
```

Chromium Edge (`Edg/`) is warned even though IndexedDB persistence works. Legacy `Edge/` is not excluded. Opera iOS (`OPT/`) is missed. Detection is not tied to an actual persistence failure.

**Fix:** Prefer feature detection / init error handling. If the UA check stays, match `edge/` and Opera iOS tokens, and treat Chromium Edge as supported.

---

### M10. AutoCovers restarts itself and can skip work after an account switch

**Where:** `src/components/AutoCovers.tsx` 44–97

`editionsDone` is a mount-lifetime ref. Join / leave / switch changes `accountId` without remounting, so the new shelf skips edition backfill. The cover/track effect depends on a signature of ids still needing work; each successful `setCover` changes that signature, sets `live = false`, and clears `tried`, so the loop restarts. Tracklist “tried” is marked even if `setTracks` later fails, which suppresses retry for 30 days.

**Fix:** Reset refs when `accountId` changes. Do not key the effect on successful writes. Mark tracks tried only after a confirmed miss or a successful save.

---

### M11. `useOnline` can stay stale, especially on iOS

**Where:** `src/lib/useOnline.ts` 4–18

Only `online` / `offline` events are observed. Returning to a Home Screen app does not re-read `navigator.onLine`. AutoCovers, search, and scan follow that flag.

**Fix:** On `visibilitychange` to `visible`, set state from `navigator.onLine`.

---

### M12. Spotify artwork cache exclusion is hostname-incomplete

**Where:** `vite.config.ts` 75–76; ADR-059

Only `hostname.endsWith('.scdn.co')` is excluded from the cover cache. Other Spotify CDN hosts would be stored, against the “kept out of the offline image cache” rule.

**Fix:** Exclude `scdn.co` and `spotifycdn.com`, or allowlist Discogs / Apple / Cover Art Archive only.

---

### M13. Invite “get” is available to any signed-in user who has the link

**Where:** `firestore.rules` 191–194

Anyone signed in, including anonymous, can `get` an invite if they know `accountId` and the 24-character code. Entropy is high (~120 bits). The join URL also contains the owner’s Firebase uid. Joining still requires Google.

**Fix:** Acceptable if the link is treated as a secret. Optional: do not put the raw uid in the URL.

---

### M14. Invitees can rewrite member labels and delete records

**Where:** `firestore.rules` 155–163

`hasAccess` can update any member, including `authUid`, and delete records. The share UI warns that an invitee can edit and delete everything. Owner reassignment is still blocked.

**Fix:** Optional tighter rules: only the owner edits members; a person may set only their own `authUid`.

---

### M15. No ESLint (or other lint) script

**Where:** `package.json` scripts

`npm run build` type-checks with `tsc -b`. There is no `lint` script, no ESLint config, and CI does not lint. React hook dependency suppressions (for example `AutoCovers`) are unchecked.

**Fix:** Add ESLint with `typescript-eslint` and `eslint-plugin-react-hooks`, and run it in CI.

---

### M16. Spec and setup docs describe a Worker that the app no longer uses

**Where:** `docs/SPEC.md` §2; `docs/SETUP.md` §§4–5; `.env.example` comments

The repo has no Worker. Discogs is called from the browser (ADR-056). SETUP still says to use consumer key + secret, not a personal token. A new contributor will configure the wrong thing.

**Fix:** Amend SPEC/SETUP to the ADR-056 browser-token design, or restore the Worker and stop storing PATs in the client.

---

### M17. Page-level tests are almost absent

**Where:** `src/App.test.tsx`; `src/pages/*`

Library tests are thorough (records, import, listening, shelf, tracklist, Discogs, rules). `App.test.tsx` covers the shell only. No tests drive Home, Collection, Record detail/editor, Add, Import, Buy, Spin, or Join. `accounts.ts` merge behaviour is untested.

**Fix:** Add a few Testing Library flows for shelf search, record detail, and import preview. Add unit tests for `copyIntoAccount` format-aware dedupe.

---

### M18. TypeScript is strict, but indexed access is unchecked

**Where:** `tsconfig.app.json`

Enabled: `strict`, `noUnusedLocals`, `noUnusedParameters`. Missing: `noUncheckedIndexedAccess`. Combined with the casts in M4, `array[0]` is assumed defined.

**Fix:** Turn on `noUncheckedIndexedAccess` and fix the resulting errors in a dedicated pass.

---

## Low

### L1. `autoUpdate` can reload mid-edit

**Where:** `vite.config.ts` 41; `src/lib/pwa.ts` 16–28

A foreground or hourly update check can reload an installed PWA while a form is dirty. Offline queues survive; unsaved React state does not.

**Fix:** Prompt on `onNeedRefresh`, or defer reload while a form is dirty.

---

### L2. Price links trust `localStorage` URLs

**Where:** `src/lib/prices.ts` 35–43; `src/components/PriceTag.tsx` 19

`findPrice` builds Discogs https URLs, but a cached `url` is written to `href` with no re-check.

**Fix:** Allowlist `https://www.discogs.com/` or rebuild the URL from the release id.

---

### L3. Google return path is restored from `localStorage` into the hash

**Where:** `src/lib/googleRedirect.ts` 115–121

State and nonce checks are solid. `pending.path` is applied as `location.hash`. Same-origin only, so this is not a classic open redirect.

**Fix:** Allowlist `/join/…` paths.

---

### L4. No Content-Security-Policy

**Where:** `index.html`; GitHub Pages deploy

Raises the cost of a future XSS turning into token theft (H3, M8).

**Fix:** A CSP meta tag or Pages headers: lock `connect-src` to Firebase, Discogs, MusicBrainz, iTunes, Spotify; lock `img-src` similarly.

---

### L5. `sidesOf` treats a zero-length track as unknown

**Where:** `src/lib/spins.ts` 79

`every((t) => t.ms)` is false for `0`. Prefer `t.ms != null`.

---

### L6. `detectEdition` `/exclusive/` has no word boundary

**Where:** `src/lib/records.ts` 42

Weaker than H6. Prefer `\bexclusive\b`.

---

### L7. Two `h1`s on Settings

**Where:** `src/App.tsx` 48; `src/pages/Members.tsx` 17

The brand is an `h1`, and Settings is a second `h1`. Screen-reader outline is noisier than it needs to be.

**Fix:** Make the Settings title an `h2` (done in the UI refresh as a small safe markup fix).

---

### L8. Cover images use empty `alt`

**Where:** `src/components/Sleeve.tsx` 59–61

Decorative empty alt is acceptable when the adjacent title is visible. On the detail page the sleeve is the main image.

**Fix:** `alt={`${title} by ${artist}`}` (done in the UI refresh).

---

### L9. Multi-batch import reports one generic error

**Where:** `src/lib/recordsStore.ts` 69–78

Same fire-and-forget pattern as H1. One `SyncNotice` can hide which batch failed.

**Fix:** Track batch failures and say how many records did not save.

---

### L10. CI does not run on pull requests

**Where:** `.github/workflows/deploy.yml` 6–8

The workflow runs on push to `main` and `workflow_dispatch`. A PR can merge without the rules tests or build having run on that branch, depending on repo settings.

**Fix:** Add `pull_request` to the workflow (build + test, no deploy).

---

### L11. `inviteCode` alphabet comment vs. characters

**Where:** `src/lib/accounts.ts` 60–64

The alphabet is 32 characters and `b % 32` is unbiased (256 ÷ 32). Fine. Documented here only because invite secrecy is the whole share model.

---

### L12. Rules tests need a running emulator and are easy to skip locally

**Where:** `package.json` `test:rules`; `docs/SETUP.md`

CI does run them. Local `npm test` does not. A rules change can look green until deploy.

**Fix:** Document this next to `npm test`, which SETUP already does; keep CI as the gate.

---

## Offline / PWA (what already holds)

- App shell precache, including the large Firebase bundle (`vite.config.ts` 72–74).
- `injectRegister: false` and update checks on visibility + hourly (`src/lib/pwa.ts`).
- Offline banner and unsupported-browser warning (`src/components/StatusBanner.tsx`).
- Duplicate check is local (`filterRecords` / Home search).
- `navigator.storage.persist()` after auth (`src/lib/AuthContext.tsx` 139–140).
- `loadPlays` treats empty + `fromCache` as “can’t tell,” not “no plays” (`src/lib/recordsStore.ts` 132–133).

---

## Security (what already holds)

- Deny-by-default catch-all (`firestore.rules` 238–240).
- `ownerAuthUid` cannot be reassigned; account delete is denied.
- Cache writes are closed to clients.
- Invite create is owner-only; access create requires a non-anonymous user, matching uid, live invite, and `joinedAt == request.time`.
- Discogs token is sent in a header, never a query string (`src/lib/discogs.test.ts`).
- Google return checks state and nonce (`src/lib/googleRedirect.ts` 124–133).
- `.env` is gitignored; CI uses public `VITE_FIREBASE_*` **variables**.
- No `dangerouslySetInnerHTML` in app source.

---

## Performance

- Collection sort/filter is in memory, so browse costs no extra reads after the first snapshot.
- Grid items use `content-visibility: auto` (ADR-038).
- Cover lookup is serialized (ADR-050/052).
- Risks: opaque SW cache vs Firestore quota (H8); data-URL covers on the record listener (ADR-044, accepted); Year recap reads one play document per play (`src/lib/recordsStore.ts` 122–131).

---

## Accessibility

The app already uses labels, `aria-pressed`, `aria-live` result counts, `role="status"` / `role="alert"`, visible `:focus-visible`, and `prefers-reduced-motion` for the disc animation. Gaps:

- Two `h1`s on Settings (L7).
- Empty cover `alt` (L8).
- No skip link to `main`.
- Mobile shelf toolbar wraps into three rows; tap targets are generally ≥ 44 px on the tab bar.
- Muted text on the dark theme is readable; light-theme muted (`#6f655a` on `#f5efe6`) is closer to the edge.

The UI refresh adds a skip link, cover alt text, a single page `h1` on Settings, and slightly stronger muted contrast.

---

## Testing

**Strong:** 18 unit files, 186 tests, covering matching, import, listening insights, Discogs token handling, Google redirect, PWA version check, and Firestore rules (separate emulator suite).

**Gaps:** page flows, `accounts.ts`, sequel tracklist match, `suggestOwner` prefix, `parseEdition` colour words, listener error paths.

`npm test` passed on this review. `npm run test:rules` was not re-run as part of the UI work; CI still gates deploy on it.

---

## Build and deploy

- `npm run build` = `tsc -b && vite build`. GitHub Pages via Actions on `main`.
- Firebase config is required at build time; missing vars fail CI.
- Rules deploy is a separate manual `npm run rules:deploy`. Shipping a new field before publishing rules produces permission-denied (ADR-052 already surfaces this).
- No lint step (M15). PRs are not in the workflow (L10).
- `orientation: 'portrait'` in the manifest (`vite.config.ts` 53) fights the landscape rules already in CSS (`src/index.css` ~3368).

---

## Suggested order of work

1. Await `copyIntoAccount` commits (H1) and stop treating listener errors as empty (H4).
2. Tighten import owner/edition matching and tracklist album equality (H5–H7).
3. Format-aware merge (M1) and catalog number on import (M3).
4. App Check or delayed account bootstrap (H2).
5. Cache wipe on sign-out/revoke (M7) and `users/{uid}` cleanup (M6).
6. Bump `react-router-dom`; add ESLint; run CI on pull requests.
7. Align SPEC/SETUP with ADR-056, or restore the Discogs proxy (H3, M16).
8. Reduce service-worker cover cache pressure (H8).

The UI refresh in this pull request does not change the data model, Firestore rules, or sync behaviour.
