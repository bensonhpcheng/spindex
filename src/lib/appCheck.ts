import type { FirebaseApp } from 'firebase/app'
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check'

/**
 * ADR-069: App Check tells the database that a request comes from this app and
 * not from a script using its public address. The key is public by design and
 * works only on the live site, so previews and tests run without it.
 */
const SITE_KEY = '6LfH8FMuAAAAAI9kcBv4S0b0Gvl1ZCt2eCBAZ80Q'
const LIVE_HOST = 'bensonhpcheng.github.io'

const SCRIPT = 'script[src^="https://www.google.com/recaptcha/enterprise.js"]'
const GIVE_UP_MS = 4000
const RETRY_MS = 30_000

/**
 * Sign-in and the database wait for this answer. Firebase's own provider never
 * gives one when Google's script is blocked or offline, which would freeze the
 * app, and never loads the script again. So: fail soon, and try again later.
 */
export class PatientProvider extends ReCaptchaEnterpriseProvider {
  private app: FirebaseApp | null = null
  private failed: Promise<never> | null = null
  private broken = false
  private failedAt = 0
  private silentAt = -Infinity

  // Both are what the SDK calls on any provider, though not in its public types.
  initialize(app: FirebaseApp): void {
    this.app = app
    this.load()
  }

  private load() {
    this.broken = false
    ;(ReCaptchaEnterpriseProvider.prototype as unknown as Internals).initialize.call(this, this.app)
    const script = [...document.querySelectorAll<HTMLScriptElement>(SCRIPT)].at(-1)
    this.failed = new Promise((_, reject) =>
      script?.addEventListener('error', () => {
        this.broken = true
        this.failedAt = Date.now()
        script.remove()
        reject(new Error('Google’s check could not be loaded'))
      }),
    )
    this.failed.catch(() => undefined)
  }

  async getToken(limitedUse?: boolean): Promise<Token> {
    if (this.broken && Date.now() - this.failedAt > RETRY_MS) this.load()
    // Sign-in and the database ask one after the other: only the first one waits.
    if (Date.now() - this.silentAt < RETRY_MS) throw new Error('Google’s check did not answer')
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        this.silentAt = Date.now()
        reject(new Error('Google’s check did not answer'))
      }, GIVE_UP_MS)
    })
    try {
      return await Promise.race([
        (ReCaptchaEnterpriseProvider.prototype as unknown as Internals).getToken.call(
          this,
          limitedUse,
        ),
        late,
        this.failed!,
      ])
    } finally {
      clearTimeout(timer)
    }
  }
}

interface Token {
  token: string
  expireTimeMillis: number
}
interface Internals {
  initialize(app: FirebaseApp | null): void
  getToken(limitedUse?: boolean): Promise<Token>
}

export function startAppCheck(app: FirebaseApp, host = location.hostname): void {
  if (host !== LIVE_HOST) return
  try {
    initializeAppCheck(app, {
      provider: new PatientProvider(SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    })
  } catch (err) {
    console.error('App Check did not start', err)
  }
}
