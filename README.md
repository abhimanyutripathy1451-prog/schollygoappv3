# SchollyGo App v3 UI

Independent UI project based on [schollygov1](https://github.com/abhimanyutripathy1451-prog/schollygov1), `master` at `be6ecb8`.

## App

- `frontend/schollygov1`: student Vite app (port 3001)

## Setup

Use Node.js 24 for the built-in SQLite session service. Run `npm.cmd ci` in `frontend/schollygov1`, then `npm.cmd start` at the project root. Open `http://localhost:3001` on the development machine. Vite development and preview use an in-memory session store restricted to loopback hosts. Restarting Vite requires signing in again. They forward requests to the real production API.

## Deployment

Use `develop` for changes. Run the checks under Verification, review the diff and merge approved changes into `master`. Tag accepted production commits with a unique version. The initial production baseline is `v3.0.0`. GitHub pushes alone do not run the VPS scripts.

### Existing Ubuntu VPS

Run from `/root/schollygoappv3` on the production master checkout with Bash, flock, Git, curl, Docker Compose and the existing .env. On first setup use `git pull --ff-only origin master` to install the scripts. Check `./verify.sh` before deploying.

| Command | Effect |
| --- | --- |
| `./verify.sh` | Checks public HTTPS status and content type for the shell, catalog, signed-out session and two worker scripts. No sign-in or writes. |
| `./deploy.sh` | Fast-forwards to origin/master, preserves running images, builds both services, checks Nginx, recreates both containers and checks production. Allow a brief interruption. |
| `./rollback.sh` | Restores the previous image pair and Compose definition locally, then checks production. Git stays at the newer commit. Fix or revert the change on master before deploying again. |

Use these commands for compatible frontend and session releases. Keep the same project name, volume, environment and service names. The scripts do not migrate or restore databases, change host Nginx or deploy the V2 API. Plan incompatible changes separately. Verify login, refresh, learning pages and logout with a test student after each release.

The first deployment requires both existing services to be running. Rollback becomes available once a deployment reaches the replacement step. Image tags containing `backup-` and the metadata under `.git/schollygo-releases` must stay on the VPS. Preserve the session volume. Do not prune backup images or replace the checkout. If a build or Nginx check fails, the running services remain in place. If replacement fails, use `./rollback.sh` before another deployment. Public checks can also fail during upstream outages, so review service status before deciding to roll back. Recovery is manual.

### Initial server configuration

Set `APP_ORIGIN` in the root `.env` to the exact public HTTPS origin (default `https://app.schollygo.com`). Run `docker compose up --build` behind an HTTPS reverse proxy forwarding the site, including `/api/v2/`, to `127.0.0.1:3001`. Preserve the browser Origin header. Do not cache API responses or log query strings, cookies, credentials or bodies. Deploy the web and session services together. A static-only deployment cannot issue the session cookie. The previous `VITE_API_URL` setting is ignored.

Nginx routes student API traffic to the private Node session service. The service calls `https://api.schollygo.com/api/v2` with the upstream Bearer credential. It accepts same-origin writes only. Use a single session service instance and retain the named SQLite volume across deployments. Restrict and encrypt the volume and backups because the database holds upstream credentials. Multiple independent stores would break global revocation.

### HTTPS and browser policy

Only the trusted reverse proxy should reach port 3001. Redirect HTTP to HTTPS at the edge and refuse plaintext API writes. Preserve the original Host and Origin and **overwrite** X-Forwarded-Proto with the actual client scheme. The container rejects missing or mismatched HTTPS forwarding and host values. Use a canonical APP_ORIGIN without a trailing slash. Verify certificate renewal, redirects and all routes on any new host before deployment. HSTS covers the app hostname for one year, without preload or subdomains. The external API operator controls its own HSTS.

The browser uses same-origin requests. Every write requires the exact Origin and the X-SchollyGo-Request header set to 1. Keep credentialed CORS disabled. Release the client and proxy together. Older installed clients must accept the PWA update before submitting changes or completing pending logout.

Run the PWA test on the production build. For a staged policy change, use Content-Security-Policy-Report-Only in nginx.conf first. Check browser violation events for scripts, workers, fonts, images and any new media sources. Repeat with Content-Security-Policy and verify the inline script test is blocked. Avoid forwarding raw violation reports, which can include private URLs. Inline styles support the existing UI animations. External avatar images are limited to the DiceBear and SchollyGo API hosts.

Container access logs contain only method, status and duration. Raw Nginx request error logs are disabled because they can include full URLs. Monitor status counts and latency. Apply equivalent exclusions at the external TLS proxy, upstream API and any observability provider. Keep query strings, request and response payloads, cookies, authorization headers and raw errors out of telemetry. The availability endpoints still require username, mobile or invite code query values.

Before release run `docker compose run --rm frontend nginx -t` with the session service available. Verify response headers on the shell, worker, API and error responses through the deployed HTTPS endpoint.

## Session lifecycle

Existing browser Bearer sessions require a fresh login. Login and signup rotate a random host-only HttpOnly cookie. Only its hash is stored alongside the upstream credential. Sessions expire after 15 days or earlier if the upstream grant ends. Activity never renews the deadline. The app restores the student through `/auth/me` and keeps one-time recovery details in memory.

Sign-out clears student state immediately. If offline or unconfirmed, the app locks and stores only a pending logout flag for this operation. On restart or reconnect it contacts the logout endpoint before allowing login or session restoration. Once reached, the proxy locks the session and retains the upstream credential exclusively for logout retries until revocation or expiry. An expired session also releases the lock. Successful PIN changes and resets invalidate every local session for the matching username. Recovery-code regeneration leaves the session unchanged. Sessions issued directly by the external API require upstream revocation. Verify this independently before rollout.

## Offline storage

The production worker precaches the app shell, manifest, icons, compiled scripts, stylesheets and WOFF2 fonts. Workbox removes superseded entries and outdated precaches on activation. API routes bypass navigation fallback and use the network only. Private responses carry `Cache-Control: private, no-store`. The app does not queue account changes, recovery submissions or quiz answers for background sync.

An interrupted signup leaves a pending flag keyed by a digest of the username. The digest is a lookup key, not an authentication factor. The pending logout flag contains no credentials or request body. Recovery files saved explicitly by the student are outside the application cache.

## App updates

A new worker waits for consent. The prompt appears after three idle seconds while the app is visible and online. Registration, PIN recovery, pending recovery acknowledgement, profile and security edits, active quizzes, transitions and session checks defer it. Update Now activates the worker and reloads only the accepting tab while safe. Later snoozes the reminder for 30 minutes in that page. Reopening the app detects an already waiting update. Browsers can activate a waiting worker when all old clients close.

## Verification

From `frontend/schollygov1`, run `npm run lint`, then `npm run build`, then `node --test tests/session.test.mjs tests/auth-components.test.mjs tests/pwa.test.mjs tests/update.test.mjs`. The PWA test requires the production build and installed Chrome (or set `CHROME_BIN` to a Chromium executable). It seeds stale cache entries, disconnects the browser, inspects storage, and checks for replay after reconnecting. The update test installs two worker revisions and checks the session cookie and expiry across activation. Tests use simulated upstream credentials. Before release, verify login, restart, expiry, revocation and recovery-code replacement with dedicated accounts through the deployed HTTPS origin.
