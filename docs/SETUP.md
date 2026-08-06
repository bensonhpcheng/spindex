# Spindex — Setup Guide

Every account, console step, and CLI command needed before and during implementation. Follow in order. Each section ends with a verification step — do not move on until it passes.

**Golden rule for this project: if any screen asks for a credit card, stop.** Nothing in this guide requires one. A card prompt means you have taken a wrong turn.

---

## 0. Prerequisites

```bash
# Check what you already have
node --version      # need v20 or later
npm --version
git --version
gh --version        # GitHub CLI — optional but used below
```

If Node is missing or old, install via [nvm](https://github.com/nvm-sh/nvm):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# restart your shell, then:
nvm install 20
nvm use 20
```

Install the GitHub CLI (optional, but several steps below are one-liners with it):

```bash
# macOS
brew install gh
# Debian/Ubuntu
sudo apt install gh

gh auth login     # follow the browser prompt
```

**Verify:** `node --version` prints v20+.

---

## 1. Repository — commit the docs

The repo exists with a LICENSE only. This adds the documentation.

```bash
git clone https://github.com/bensonhpcheng/spindex.git
cd spindex

# Copy README.md into the repo root and the docs/ folder alongside it,
# so the tree looks like:
#   spindex/README.md
#   spindex/docs/SPEC.md
#   spindex/docs/TICKETS.md
#   spindex/docs/CONTEXT.md
#   spindex/docs/SETUP.md

git add README.md docs/
git commit -m "docs: add spec, tickets, ADRs, and setup guide"
git push
```

Set the description and topics:

```bash
gh repo edit bensonhpcheng/spindex \
  --description "Log your record collection. Offline-first PWA." \
  --add-topic vinyl \
  --add-topic pwa \
  --add-topic discogs \
  --add-topic firebase \
  --add-topic record-collection
```

Without `gh`: **Repo → About (gear icon, top right) → fill Description and Topics → Save.**

**Verify:** `gh repo view bensonhpcheng/spindex` shows the description and topics.

---

## 2. Firebase — project, Auth, Firestore

### 2.1 Create the project

```bash
npm install -g firebase-tools
firebase login          # opens a browser
firebase projects:create spindex-app
```

If `spindex-app` is taken, Firebase will say so — try `spindex-app-1` or similar and use that ID everywhere below.

```bash
firebase projects:list  # confirm it appears
```

### 2.2 Enable Auth providers — console only

There is no CLI for this. In the [Firebase console](https://console.firebase.google.com):

1. Select your project
2. **Build → Authentication → Get started**
3. **Sign-in method** tab
4. Click **Email/Password** → toggle **Enable** (leave "Email link" off) → **Save**
5. Click **Add new provider → Google** → toggle **Enable** → set a support email → **Save**

> **Do not enable Phone.** Phone auth bills per verification. This is the single most expensive mistake available in this console.

### 2.3 Create the Firestore database — console only

1. **Build → Firestore Database → Create database**
2. Choose **Production mode** (rules come from T-02; locked-down is the safe default)
3. Pick a location close to you — `nam5 (us-central)` for the US East Coast. **This is permanent.**

### 2.4 Register the web app and capture config

1. **Project Overview → gear icon → Project settings**
2. Scroll to **Your apps → Web (`</>`)**
3. Nickname: `spindex-web`. **Leave "Firebase Hosting" unchecked** — we deploy to GitHub Pages.
4. Copy the `firebaseConfig` values into your local `.env`:

```bash
# .env  (gitignored — never commit this)
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=spindex-app.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=spindex-app
VITE_FIREBASE_STORAGE_BUCKET=spindex-app.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

These are **not secrets** — Firebase web config is designed to be public, and security comes from Firestore rules. They live in `.env` for convenience, not confidentiality.

### 2.5 Authorize the Pages domain

**Authentication → Settings → Authorized domains → Add domain →** `bensonhpcheng.github.io`

Skip this and Google sign-in fails silently in production.

### 2.6 Service account key — for the Worker (needed at T-06)

1. **Project settings → Service accounts → Generate new private key → Generate key**
2. A JSON file downloads. **This one IS a secret.** Never commit it.

```bash
mkdir -p ~/.spindex-secrets
mv ~/Downloads/spindex-app-*.json ~/.spindex-secrets/service-account.json
chmod 600 ~/.spindex-secrets/service-account.json
```

**Verify:** confirm the Spark plan is active — console left sidebar shows your plan at the bottom. It should read **Spark**, with no payment method attached.

---

## 3. GitHub Pages

Needed for T-01B.

1. **Repo → Settings → Pages**
2. **Source → GitHub Actions** (not "Deploy from a branch")
3. Save

That is the whole manual step; T-01B adds the workflow file that does the deploying.

**Verify:** after T-01B's first push to `main`, **Actions** tab shows a green run and `https://bensonhpcheng.github.io/spindex/` loads.

---

## 4. Discogs — API application

Needed for T-07.

### 4.1 Register

1. Create a Discogs account if you don't have one
2. Go to <https://www.discogs.com/settings/developers>
3. Click **Create an Application**
4. Fill in:
   - **Application name:** `Spindex`
   - **Description:** `Personal record collection tracker`
   - **Homepage / callback:** `https://bensonhpcheng.github.io/spindex/`
5. Save

You now have a **Consumer Key** and **Consumer Secret**. These are what the Worker uses.

> **Use the Consumer Key + Secret, not the Personal Access Token.** Key+secret gives read-only access to public data without tying app traffic to your personal account. The personal token authenticates as *you*, which is both unnecessary and a liability for a multi-user app.

> **Do not fill out Seller Settings.** It is the only way to unlock the `price_suggestions` endpoint, and that endpoint is deliberately rejected in ADR-028 — it returns Restricted Data that may not be served to third-party users.

### 4.2 Test your credentials

```bash
curl -s -H "User-Agent: Spindex/0.1 +https://github.com/bensonhpcheng/spindex" \
  "https://api.discogs.com/releases/249504?key=YOUR_KEY&secret=YOUR_SECRET" \
  | head -c 400
```

You should get JSON for *Never Gonna Give You Up*. Check the price fields specifically:

```bash
curl -s -H "User-Agent: Spindex/0.1 +https://github.com/bensonhpcheng/spindex" \
  "https://api.discogs.com/releases/249504?key=YOUR_KEY&secret=YOUR_SECRET" \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print('lowest_price:', d.get('lowest_price')); print('num_for_sale:', d.get('num_for_sale'))"
```

These two fields are the *entire* basis of T-13. If they come back `None`, the release has no active listings — try a more common release.

Inspect your rate-limit headers:

```bash
curl -s -D - -o /dev/null \
  -H "User-Agent: Spindex/0.1 +https://github.com/bensonhpcheng/spindex" \
  "https://api.discogs.com/releases/249504?key=YOUR_KEY&secret=YOUR_SECRET" \
  | grep -i ratelimit
```

You should see `X-Discogs-Ratelimit`, `X-Discogs-Ratelimit-Used`, `X-Discogs-Ratelimit-Remaining`. **The queue in T-07 reads these — they are not optional telemetry.**

> The `User-Agent` header is **mandatory** on every request. Requests without a unique one are throttled harder or rejected.

**Verify:** all three curl commands return data, and the ratelimit headers are present.

---

## 5. Cloudflare Workers

Needed for T-06.

### 5.1 Account and CLI

1. Sign up at <https://dash.cloudflare.com/sign-up> — free, no card
2. Verify your email

```bash
npm install -g wrangler
wrangler login      # opens a browser to authorize
wrangler whoami     # confirms account
```

### 5.2 Create the Worker

```bash
cd ~/code                      # or wherever you keep projects
npm create cloudflare@latest spindex-worker
```

Answer the prompts:
- **Template:** Hello World Worker
- **Language:** TypeScript
- **Deploy now?** No — deploy after secrets are set

```bash
cd spindex-worker
```

### 5.3 Set secrets

Never put these in `wrangler.toml`. `wrangler secret` stores them encrypted server-side.

```bash
wrangler secret put DISCOGS_CONSUMER_KEY
# paste the key when prompted, press Enter

wrangler secret put DISCOGS_CONSUMER_SECRET
# paste the secret

# The whole service-account JSON as one secret:
wrangler secret put FIREBASE_SERVICE_ACCOUNT < ~/.spindex-secrets/service-account.json
```

Confirm:

```bash
wrangler secret list
```

You should see three names and **no values** — that is correct behaviour.

### 5.4 Non-secret config

In `wrangler.toml` (safe to commit):

```toml
name = "spindex-worker"
main = "src/index.ts"
compatibility_date = "2026-08-05"

[vars]
ALLOWED_ORIGIN = "https://bensonhpcheng.github.io"
DISCOGS_USER_AGENT = "Spindex/0.1 +https://github.com/bensonhpcheng/spindex"

# Guardrail: fail fast rather than silently approaching the free-tier ceiling
[limits]
cpu_ms = 10
```

### 5.5 Deploy

```bash
wrangler deploy
```

Note the `*.workers.dev` URL it prints — that is your API base.

```bash
curl https://spindex-worker.<your-subdomain>.workers.dev/health
```

**Verify:** `wrangler secret list` shows three secrets, `wrangler deploy` succeeds, and the Cloudflare dashboard shows **Workers Free** with no payment method.

---

## 6. Free-tier verification checklist

Run through this after setup and again before any release. Every line must pass.

- [ ] Firebase console shows **Spark** plan, no payment method attached
- [ ] Firebase Auth: Email/Password and Google enabled, **Phone disabled**
- [ ] `bensonhpcheng.github.io` is in Firebase authorized domains
- [ ] Firebase Storage is **not** enabled (it forces Blaze)
- [ ] Cloudflare dashboard shows **Workers Free**, no card
- [ ] `wrangler secret list` returns three secrets, no values
- [ ] `wrangler.toml` contains no secrets and is committed safely
- [ ] Discogs app registered; **Seller Settings not filled in**
- [ ] `.env` is gitignored: `git check-ignore -v .env` prints a match
- [ ] No secret appears in the built bundle: `npm run build && grep -ri "consumer_secret\|private_key" dist/` returns nothing
- [ ] GitHub Pages source is set to **GitHub Actions**

---

## 7. Ceilings to watch

Cross-reference SPEC.md §6. These are the numbers that turn into outages rather than invoices.

| Limit | Value | Where it bites |
|---|---|---|
| Firestore reads | 50k/day | Collection browse without pagination |
| Firestore writes | 20k/day | Bulk import (deferred to v2) |
| Worker subrequests | **50 per invocation** | Any fan-out loop |
| Worker CPU | **10ms per invocation** | JWT signing — cache the token (T-06) |
| Worker connections | **6 simultaneous outgoing** | `Promise.all` over Discogs calls |
| Worker requests | 100k/day **and 1,000/min** | — |
| Discogs | 60/min **per source IP** | Shared, rotating Cloudflare IPs — expect 429s you didn't cause |
| Discogs price cache | **6h TTL, contractual** | Do not raise it. API Terms, not tuning |

## 8. Troubleshooting

**Google sign-in silently fails in production** → `bensonhpcheng.github.io` missing from Firebase authorized domains (§2.5).

**Client routes 404 after refresh on Pages** → Vite `base` is not `/spindex/`, or you are not using a hash router (T-01A).

**Discogs returns 429 immediately** → expected. The limit is per source IP and Cloudflare's egress pool is shared. Confirm the queue and backoff in T-07 are handling it rather than surfacing an error.

**Discogs returns empty `images` / no `coverUrl`** → the request was not authenticated. Image *URLs* require auth to obtain, even though the images themselves load without it.

**Worker exceeds CPU limit** → you are minting a Google access token per request. Cache it until expiry (T-06).

**`persistentLocalCache` is slow** → known issue, flagged in ADR-032. Benchmark against the real IndexedDB cache before optimizing elsewhere.
