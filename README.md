# Relay

Upload one image or video, write one caption, pick your platforms, and click **POST TO ALL**.
Relay publishes to Instagram, Facebook, TikTok, X, LinkedIn, Pinterest and YouTube at the same time through each platform's official API and OAuth sign-in.

- **One-click publishing** to every selected account at once. Each platform publishes independently, so one failure never cancels the others.
- **Safe retries.** Retrying re-sends only to the platforms that failed. Platforms that already succeeded are never posted to twice.
- **Per-platform captions** when you want them, with the same caption everywhere by default. Each platform gets live character counts and validation, plus a realistic preview of how the post will look.
- **Scheduling** with a month calendar and an upcoming list. Drag a post to another day to reschedule it, or edit, delete or publish it right away.
- **Post management** with Published, Failed, Scheduled and Processing views and per-platform status and errors.
- **Account management:** connect, disconnect, refresh authorizations, view granted permissions, see API errors, and pick per-account options (Pinterest board, TikTok/YouTube visibility).
- **Security:** OAuth tokens are encrypted at rest with AES-256-GCM and never sent to the browser. API secrets live only in server environment variables. Media URLs given to platforms are signed and expire.
- Light and dark mode, and responsive layouts for desktop, tablet and phone.

## Open Relay with one click

1. Install **Node.js 22 or newer** (the LTS version from [nodejs.org](https://nodejs.org)). You only do this once.
2. Download this repository (green **Code** button → **Download ZIP**, then unzip it) or clone it.
3. Double-click the launcher for your computer:
   - **Mac:** `Start Relay.command`. The first time, macOS may warn that it's from an unidentified developer: right-click it, choose **Open**, then **Open** again.
   - **Windows:** `Start Relay.bat`. If SmartScreen appears, click **More info → Run anyway**.

Relay opens in your browser. The first run installs everything (about a minute) and shows your **password** in the launcher window, which is also saved in `.env.local`. After that it starts in a few seconds. If Relay is already running, the button just opens it again.

Keep the launcher window open while you use Relay; close it to stop Relay. Scheduled posts only go out while it's running. From a terminal, `npm run app` does the same thing.

## Quick start (developers)

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local     # then set APP_PASSWORD (and APP_SECRET for production)
npm run dev                    # http://localhost:3000
```

Sign in with `APP_PASSWORD`. With `DEMO_MODE=true` (the default), any platform without credentials connects a **simulated** account. This lets you try the whole workflow (publishing, partial failures, retries, scheduling) before you set up any developer apps. Demo posts never leave Relay. `DEMO_FAILURE_RATE` controls how often a simulated publish fails.

```bash
npm test          # unit tests (publishing/retry logic, validation, encryption)
npm run build && npm start
```

## Connecting the real platforms

Each platform requires you to create a developer app and add its credentials to `.env.local`. Register this redirect URI with every platform:

```
{APP_URL}/api/oauth/{platform}/callback      e.g. https://relay.example.com/api/oauth/instagram/callback
```

| Platform | Where to create the app | Env vars | Permissions Relay requests | Notes |
|---|---|---|---|---|
| Facebook | developers.facebook.com → App with **Facebook Login for Business** | `FACEBOOK_CLIENT_ID/SECRET` | `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `business_management` | Posts to Pages you manage. Needs App Review for accounts other than yours. |
| Instagram | developers.facebook.com → **Instagram API with Instagram Login** | `INSTAGRAM_CLIENT_ID/SECRET` | `instagram_business_basic`, `instagram_business_content_publish` | Business/Creator accounts only. Instagram downloads the media, so `APP_URL` must be public https. |
| TikTok | developers.tiktok.com → Login Kit + **Content Posting API** (Direct Post) | `TIKTOK_CLIENT_KEY/SECRET` | `user.info.basic`, `video.publish` | Until TikTok audits the app, posts are private ("Only me"). Photo posts require a verified domain. |
| X | developer.x.com → Project app, **OAuth 2.0**, type *Web App (confidential)* | `X_CLIENT_ID/SECRET` | `tweet.read tweet.write users.read media.write offline.access` | Posting requires a paid API tier. |
| LinkedIn | linkedin.com/developers → add **Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn** | `LINKEDIN_CLIENT_ID/SECRET` | `openid profile w_member_social` | Tokens last 60 days. Most apps get no refresh token, so Relay warns you before expiry. |
| Pinterest | developers.pinterest.com → App | `PINTEREST_CLIENT_ID/SECRET` | `boards:read pins:read pins:write user_accounts:read` | Choose the target board in Accounts. Trial access creates Pins visible only to you. |
| YouTube | console.cloud.google.com → enable **YouTube Data API v3**, OAuth client *Web application* | `YOUTUBE_CLIENT_ID/SECRET` | `youtube.upload`, `youtube.readonly` | Uploads from unverified projects are locked private until Google audits the project. Default quota is about 6 uploads a day. |

Restart the server after changing env vars. Platforms with credentials show **Live API** on the Accounts page.

## How it works

```
src/
  app/(app)/          Publish (composer), Posts, Calendar, Accounts pages
  app/api/            REST endpoints: posts, retry, media upload, accounts, OAuth start/callback, cron
  lib/platforms/      One module per platform (OAuth, token refresh, publish) + meta.ts (limits, validation)
  lib/publisher.ts    Publishes all targets in parallel; per-target status; retry-only-failed; token refresh
  lib/scheduler.ts    In-process scheduler (every 15 s) started from instrumentation.ts
  lib/repo.ts, db.ts  SQLite storage (accounts, media, posts, post_targets, oauth_states)
  lib/crypto.ts       AES-256-GCM token encryption, PKCE, HMAC signing
  proxy.ts            Requires a signed session on every page and API route
```

- **Every post has one target per account.** Each target has its own status (`pending → processing → published | failed`), error, attempts and link. The post's overall status (published, partly failed, failed, processing, scheduled) is derived from its targets.
- **Retry** claims the post atomically and re-runs only targets that are not `published`.
- **Tokens** are refreshed automatically before they expire, one refresh per account at a time (X and TikTok rotate refresh tokens). If a refresh fails, the account is flagged in Accounts with the API's error and a Reconnect button.
- **Scheduling** runs inside the Node server. If you deploy where the process can sleep, also call `GET /api/cron` every minute with `Authorization: Bearer $CRON_SECRET`. Claims are atomic, so running both is safe.
- **Restarts:** publishes interrupted by a restart are marked failed with a clear message, so you can retry them.

## Deploying

Relay is a long-running Node app. It needs a persistent disk for `DATA_DIR`, which holds the SQLite database, uploaded media and the generated secret if `APP_SECRET` is unset. Good fits are a VPS, Railway, Render, Fly.io, or Docker with a mounted volume. Serverless hosts with ephemeral disks (such as Vercel) aren't suitable as-is.

Production checklist:
- Set `APP_URL` to the public https URL.
- Set a strong `APP_PASSWORD` and `APP_SECRET` (`openssl rand -base64 48`).
- Back up `DATA_DIR`.
- Changing `APP_SECRET` makes stored tokens unreadable, and every account must reconnect.

The data layer is a single module (`src/lib/repo.ts`). Moving to Postgres for multi-instance deployments means replacing that module only.
