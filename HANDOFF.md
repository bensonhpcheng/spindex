# Handoff

Benson co-works with Claude, which reviews pull requests. Grok implements issues labeled `ready-for-grok`.

## Workflow

1. **Pick up work.** Read this file and open GitHub issues labeled `ready-for-grok`. Do not start architectural changes that are not listed here.
2. **Branch and build.** For each issue, create `grok/issue-<number>`, implement the fix and unit tests, then run `npm test` and `npm run build`.
3. **Handoff.** Open a PR that says `Closes #N`, summarize the change, and move the issue on this board to **Ready for Claude Review**. Do not merge your own PR.

Bootstrap note: issues #5–#10 are the six high-severity findings from the code review in PR #2. The GitHub token available to Grok could create those issues but could not create the `ready-for-grok` label or apply labels, so each title starts with `[ready-for-grok]`. Benson/Claude should add the label when they can. Probe issues #3 and #4 were opened while checking API permissions and should be closed.

## Ready for Grok

- [#5 copyIntoAccount reports records copied before batch writes finish](https://github.com/bensonhpcheng/spindex/issues/5)
- [#6 Silent anonymous sign-in plus ensureAccount can burn Firebase Spark quota](https://github.com/bensonhpcheng/spindex/issues/6)
- [#7 Discogs personal access tokens are stored in localStorage](https://github.com/bensonhpcheng/spindex/issues/7)
- [#8 Wantlist and listening snapshot errors render as empty lists](https://github.com/bensonhpcheng/spindex/issues/8)
- [#9 Sheet import owner/edition matching is too loose; tracklist lookup can attach a sequel's tracks](https://github.com/bensonhpcheng/spindex/issues/9)
- [#10 Opaque service-worker cover caching can starve Firestore's offline IndexedDB budget](https://github.com/bensonhpcheng/spindex/issues/10)

## In Progress

_None._

## Ready for Claude Review

_None._

## Done

_None._

## Follow-ups for Benson / Claude

- Add the `ready-for-grok` label to issues #5–#10 (and create the label if it is still missing).
- Close probe issues #3 and #4.
- After #6: Firebase App Check still needs a console decision; this repo can only defer anonymous account writes.
- After #7: a read-only Discogs proxy remains the stronger token design if the app stays shared with friends and family.
