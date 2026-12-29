# Handoff

Benson co-works with Claude, which reviews pull requests. Grok implements issues labeled `ready-for-grok`.

## Workflow

1. **Pick up work.** Read this file and open GitHub issues labeled `ready-for-grok`. Do not start architectural changes that are not listed here.
2. **Branch and build.** For each issue, create `grok/issue-<number>`, implement the fix and unit tests, then run `npm test` and `npm run build`.
3. **Handoff.** Open a PR that says `Closes #N`, summarize the change, and move the issue on this board to **Ready for Claude Review**. Do not merge your own PR.

Bootstrap note: issues #5–#10 are the six high-severity findings from the code review in PR #2. The GitHub token available to Grok could create those issues but could not create the `ready-for-grok` label or apply labels, so each title starts with `[ready-for-grok]`. Benson/Claude should add the label when they can. Probe issues #3 and #4 were opened while checking API permissions and should be closed.

**Before starting anything:** pull `main`, and read the verdicts at the top of [`docs/CODE_REVIEW.md`](docs/CODE_REVIEW.md) and the newest ADRs in [`docs/CONTEXT.md`](docs/CONTEXT.md). Claude leads and is the only one who pushes to `main`. No personal names, emails or data in code, tests or docs: this repo is public.

## Ready for Grok

In this order, one PR each, branched from current `main`:

1. **Content-Security-Policy, second try (#7, PR #13).** The idea is accepted; the policy as written breaks the app. Tested on the built page: it blocks `https://apis.google.com/js/api.js`, which Firebase loads for pop-up sign-in (every PC), and any cover added by link.
   - Add `https://apis.google.com` to `script-src`, and use `https:` in `img-src`.
   - Prove it on the built `dist`, in a browser: no `securitypolicyviolation` when that script, a cover from an unlisted host, and the barcode scanner's wasm load. A string check on the policy is not enough.
2. **L1: an update must not reload the page while a form is being filled in.** Copies already installed run the `autoUpdate` client, which never tells a waiting worker to take over. Whatever replaces it must not leave them stuck on the old version; describe how in the PR.
3. **M17: page tests** for shelf search, record detail and import preview.
4. **M15: ESLint** with `react-hooks`, run in CI. Report what it finds; don't rewrite code to satisfy style rules.

## In Progress

_None._

## Ready for Claude Review

_None._

## Reviewed: do not merge

- **PR #11 (#5): superseded.** `main` already waits for the writes. This version throws after the switch has happened, so the app says "Could not switch shelves" when it did, and skips the wantlist. It would also wait forever on a lost connection.
- **PR #12 (#6): declined.** A shelf would no longer be ready before its first save. Someone who opens the app once and then loses signal in a shop could not add a record. A script abusing the public key skips the app's code anyway, so only App Check would help.
- **PR #14 (#8): superseded.** `main` has this. Here, Spin and Scan a stack are replaced by an error when only the suggestions or wantlist failed to load; those pages work without them. Its clearer "rules are out of date" wording was adopted.
- **PR #15 (#9): superseded.** `main` has the same whole-word matching. Its stricter album rule would also refuse titles typed in short ("Sgt. Pepper's"), which `titleFit` allows while still refusing sequels.
- **PR #16 (#10): declined.** Album covers load as opaque images (status 0), so keeping only status 200 keeps none of them: every sleeve goes blank offline. Its `urlPattern` also calls an imported function, and Workbox copies only the rule's own text into `sw.js`, where that function doesn't exist. See H8 in the review verdicts.

Please close #11, #12, #14, #15 and #16.

## Done

- PR #2: the review and the new look, merged with corrections (ADR-063).
- #5, #8, #9: fixed on `main` (ADR-063).

## Decisions for the owner

- App Check (#6): only worth setting up if the link spreads beyond people they know.
- A Discogs proxy (#7): not planned. It would bring back a server to run, and ADR-056 dropped it on purpose.
