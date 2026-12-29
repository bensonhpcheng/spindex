/** Same permission-denied copy as record writes (ADR-052). */
export function snapshotLoadError(what: 'wantlist' | 'listening data', err: unknown): string {
  return (err as { code?: string } | null)?.code === 'permission-denied'
    ? `Couldn’t load your ${what}: the database refused it. Its rules are likely out of date — re-publish firestore.rules in the Firebase console.`
    : `Could not load your ${what}.`
}
