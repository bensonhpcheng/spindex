# Spindex

A PWA for logging a physical record collection.

Its primary job is answering **"what do I own?"** — including while standing in a record store with one bar of signal. A wishlist and Discogs-sourced valuation orbit that core.

## Status

**Live:** https://bensonhpcheng.github.io/spindex/ (deploys on every push to `main`).

Two jobs: track the vinyl and CDs you own, and recommend physical copies to buy from your Spotify data export. Also: Google Sheet import, real cover lookup or photo upload, offline "Do I own this?", install-to-home-screen, no sign-in screen, and the Listen on Spotify link are built. See [`docs/TICKETS.md`](docs/TICKETS.md) for the build order, and [`docs/SETUP.md`](docs/SETUP.md) for every account and console step it depends on.

## Design constraint

**Zero cost, no card on file.** Every architectural decision is downstream of this:

| Component | Tier | Watch out for |
|---|---|---|
| Firestore | Spark | 50k reads / 20k writes / day |
| Firebase Auth | Free | **Phone auth bills — email + Google only** |
| Cloudflare Workers | Free | **50 subrequests, 10ms CPU, 6 connections per invocation** |
| GitHub Pages | Free | No custom domain |
| Discogs API | Free | 60 req/min **per source IP**, shared |
| File storage | **none** | **Firebase Storage requires the paid Blaze plan** |

Cloudflare Workers exist in this stack specifically because Firebase's free tier blocks outbound network calls, which the Discogs integration requires.

Spotify was cut in August 2026 when Developer Mode began requiring Premium. It returned in December 2026 in a household-only form: the owner already pays for Premium, so the incremental cost is zero. It covers a Listen on Spotify link and an on-device import of Spotify's data export. Connecting a Spotify account is optional (ADR-059). See [`docs/SPEC.md`](docs/SPEC.md) §4.5 and ADR-035–038.

## Development

```bash
npm install
npm run dev      # local dev server
npm test         # vitest, single run
npm run build    # type-check + production build
```

Copy `.env.example` to `.env` and fill in the Firebase web config (docs/SETUP.md §2.4). `.env` is gitignored.

## Documentation

- [`docs/SPEC.md`](docs/SPEC.md) — architecture, data model, feature specifications
- [`docs/TICKETS.md`](docs/TICKETS.md) — implementation tickets with dependencies and acceptance criteria
- [`docs/CONTEXT.md`](docs/CONTEXT.md) — architectural decision records and their rationale
- [`docs/SETUP.md`](docs/SETUP.md) — step-by-step account, console, and CLI setup

## Milestones

**Build order (single user, ADR-039–043):** condition legend + wishlist next. Discogs prices come last and are optional. The full table is in [`docs/TICKETS.md`](docs/TICKETS.md).

Original milestones (history):

1. **Usable app, no external APIs** (T-01A, T-01B, T-02 → T-05) — manual entry, collection browse, offline duplicate check. Genuinely useful standalone; ship before anything else.
2. **Discogs** (T-06 → T-08, T-09, T-13, T-15) — search-based entry, wishlist, price display, attribution compliance.
3. **Spotify, household only** (T-16 ✅, T-17 → T-18, T-19, T-20) — listen link, linked libraries, history import, and "on repeat, not on your shelf".

## Attribution

This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.

## License

MIT
