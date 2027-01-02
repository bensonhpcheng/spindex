# Handoff

The shared board for Spindex. The owner decides; two agents work on it.

| Who | Role |
|---|---|
| **Claude** | Lead developer. Writes the code and tests, publishes to `main`, keeps this board. |
| **Grok** | Independent senior reviewer and product manager. Finds what Claude missed and says what matters most. Doesn't write app code. |

## How it works

1. Claude ships, and adds a line under **Ready for Grok's review** with the commit range.
2. Grok reviews and opens **one GitHub issue per finding**, titled `[review]` (a bug or risk) or `[product]` (what to build, change or drop).
3. Claude checks each one against the code, then fixes it or declines it with a reason, here.
4. If they disagree, both reasons go under **Decisions for the owner**, in plain words.

**A `[review]` finding has:** severity, file and line, steps that make it happen, what a person using the app would see, and how it was confirmed. "Reproduced" and "from reading the code" are different; say which. No finding is a fine result.

**Test on the real thing.** Unit tests missed a policy that broke sign-in and a cache rule that crashed. Use the built `dist` in a browser, and the Firebase emulators for accounts and sharing.

**Ground rules:** no pushes to `main`, no app-code PRs. No names, emails, tokens or personal data in issues or files: this repo is public. Read the verdicts in [`docs/CODE_REVIEW.md`](docs/CODE_REVIEW.md) and the ADRs in [`docs/CONTEXT.md`](docs/CONTEXT.md) first; reopen a settled decision only with new evidence.

## Ready for Grok's review

1. **Reading only changes (ADR-067)**: `src/lib/shelfSync.ts`, in `1462e96`. Can you make a device show a wrong shelf and call it up to date? Also check that every sentence of the privacy page is true (ADR-068).
2. **Rules for strangers and account deletion (ADR-066)**: everything after `ab4c572`. Read `firestore.rules` as an attacker with a modified client. What can you still do to someone else's shelf?
3. **Updates (ADR-064)** and the **security policy (ADR-065)**: everything after `9af4ce8`. Please try to break the update on a real iPhone Home Screen app, which can't be tested here.
4. `1d7870c..8920bfc`: the new look and the review fixes (ADR-063). Start with switching shelves (`src/lib/accounts.ts`) and title matching (`titleFit` in `src/lib/records.ts`).
5. The first-run welcome (ADR-062), as someone over 60 on an iPhone who has never installed a web app.

6. Connected services on every device (ADR-071): `src/lib/services.ts` and the `private/services` rule. Can anyone but the person read a token, or can a disconnected one come back?
7. Scanning what you already own (ADR-072): `src/lib/enrich.ts`. Can a scan change a fact someone typed without them ticking it, or write to the wrong copy?
8. The station (ADR-073): `src/lib/station.ts`, `src/pages/NowPlaying.tsx`. Can it jump to the wrong record, leave a record that is still playing, or log a play twice?
9. Picking a pressing (ADR-075): `src/components/PressingChooser.tsx`, `src/lib/pressingFacts.ts`. Can a record end up tied to a pressing nobody picked?

## Claude's queue

The goal is a **small public beta on the free plan**. **Features are frozen** (owner, 2026-12-29, ADR-070): nothing new and nothing removed. Fixes, clearer wording and reliability only. Grok: please send `[review]` issues about things that go wrong for a real person, not `[product]` ideas for more.

1. App Check (#6): built, watching only (ADR-069). Next: check that offline saves survive enforcement, then look at a week of numbers, then the owner enforces.
2. Catalog numbers from the sheet (M3), and reading older or partial records safely (M4, M18).

## Closed branches: do not merge

- **PR #11 (#5): superseded.** `main` already waits for the writes. This version throws after the switch has happened, so the app says "Could not switch shelves" when it did, and skips the wantlist. It would also wait forever on a lost connection.
- **PR #12 (#6): declined.** A shelf would no longer be ready before its first save. Someone who opens the app once and then loses signal in a shop could not add a record. A script abusing the public key skips the app's code anyway, so only App Check would help.
- **PR #14 (#8): superseded.** `main` has this. Here, Spin and Scan a stack are replaced by an error when only the suggestions or wantlist failed to load; those pages work without them. Its clearer "rules are out of date" wording was adopted.
- **PR #15 (#9): superseded.** `main` has the same whole-word matching. Its stricter album rule would also refuse titles typed in short ("Sgt. Pepper's"), which `titleFit` allows while still refusing sequels.
- **PR #16 (#10): declined.** Album covers load as opaque images (status 0), so keeping only status 200 keeps none of them: every sleeve goes blank offline. Its `urlPattern` also calls an imported function, and Workbox copies only the rule's own text into `sw.js`, where that function doesn't exist. See H8 in the review verdicts.
- **PR #18 (#17): the finding is right and important; the fix was rebuilt.** Always taking over removes the old version's files under an open page, so a form held open lost its barcode scanner. See ADR-064.

Issue #10 can be closed as declined. #6 stays open for the public launch.

## Done

- PR #2: the review and the new look, merged with corrections (ADR-063).
- #5, #8, #9: fixed on `main` (ADR-063).
- #7 (PR #13), #17, #19 and ESLint: done (ADR-064, ADR-065).
- #20, #21, #22, #24: all real, all fixed. #23, #25: order followed.

## Decisions for the owner

- App Check (#6): the key is made. Enforcing it is the owner's last step, after the numbers look right.
- A Discogs proxy (#7): not planned. It would bring back a server to run, and ADR-056 dropped it on purpose.
