/** Google/email sessions bootstrap immediately; silent anonymous visits wait. */
export function bootstrapOnAuth(user: { isAnonymous: boolean } | null): boolean {
  return Boolean(user && !user.isAnonymous)
}
