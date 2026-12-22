# Healthspan app source

- `src/coach/flying-pig.html`: the app UI (views, workout mode, Health page). Edit this for design and feature changes.
- `src/pwa/platform.js`: Supabase data layer, sign-in, attachment text reading.
- `src/pwa/port.py`: builds `src/pwa/app.html` from the two files above (head tags, Supabase wiring, version stamp) and stamps the cache name in `sw.js`.
- `src/build.sh`: builds, copies to `index.html` at the repo root, syntax-checks, writes fresh synthetic fixtures for `FP_NOW`'s date into a temp folder, and runs both test suites on them with the browser clock pinned to `FP_NOW` (default `2026-12-15T10:00:00-05:00`, America/New_York). Prints `ALL TESTS PASS` or `TESTS FAILED`. `--suites` runs the suites only (no build); `--real` runs them on the real rows in `src/export` and prints counts without gating.
- `src/tools/datematrix.sh`: runs the suites at several pinned dates (Sunday, Monday, after the daylight time switch, the day before the race) and prints one line per date; fails on any failure or when a check count differs between dates.
- `src/pwa/mock-sb.js`: the fake Supabase client the suites, `crawl.js` and screenshot scripts inject (seed placeholder `__SEED__`; harnesses serve it for any URL containing `supabase-js`). Test switches: `__failNext` (`true`/`'network'`, `'jwt'`, `'rls'`), `__offline` (also when `navigator.onLine` is false), `__delay`, `__authHang`, `__authDelay`, `__authEnded` (server ended the sign-in: SIGNED_OUT while starting, empty reads, refused writes), `__rtStatus(status)`, localStorage `mock-empty`.
- `vendor/supabase-js-2.45.4.js`: supabase-js served from this site (byte-identical to the npm 2.45.4 UMD build, MIT, `vendor/LICENSE-supabase-js`) so the service worker can store it. To upgrade, add the new file under a new name and change `SUPABASE_JS` in `port.py`; the build stamps it into `sw.js`.
- Launch and offline: boot draws from the phone's copy at once using the user saved in localStorage `fp-auth` and never waits on the token refresh; the sign-in screen shows only when no user is saved, on `SIGNED_OUT` (heard from the moment supabase-js is created, so one fired while it starts is not missed), or when an online read comes back empty with no session. While signed out the outbox is kept, not sent. `sw.js` precaches the shell and supabase-js, and serves the stored shell when a navigation takes over 2.5 s. A pill under the large title (`#syncRow`, opens the Sync sheet) shows "Offline", "N changes waiting" or "Updated 2 h ago" (only after a failed or 5 s load with the last sync over 10 min old). Realtime rejoin and the `online` event reload everything. `port.py` takes the theme colour and manifest colours from `--bg` and adds the manifest `id`. The service worker also registers on `localhost`, which `vv2.js` uses to test a real install and an offline relaunch.
- Saving: `platform.js` keeps writes that fail for lack of signal or an expired sign-in in localStorage `fp-outbox` (one entry per row, patches combined) and re-sends them on `online`, on return to the app, after a token refresh and every 30 s; `FP.sync` exposes `pending()`, `lastSync`, `online`, `flush()`. `ref.update()` re-reads the server row and merges, so watch and coach fields are kept.
- `src/pwa/vv2.js`, `src/pwa/vv3.js`: Playwright tests at iPhone size, light and dark. Playwright comes from `package.json` (`npm ci`, then `npx playwright install chromium` once).
- Edge functions `hae` and `push` must be deployed with `verify_jwt` off: `hae` checks its own key (`?k=`), the push trigger calls `/push/send` with only `x-push-key`, and the app fetches `/push/vapid` with no token. Deploy through the Supabase connector (or `supabase functions deploy <name> --no-verify-jwt`). Migrations are applied in the SQL editor; `supabase/migrations/` is the record.
- `src/tools/crawl.js`: taps every visible control on every tab and day, one level into each sheet, and reports script errors (`node src/tools/crawl.js "$PWD" /tmp/crawl`; prints `errors=0 bad=0` when clean). Run it after a UI change that touches many screens; it is not part of `build.sh`.
- `src/tools/make_fixtures.py`: writes synthetic, non-personal fixtures (`--out DIR`, `--today YYYY-MM-DD`; every date, milestones included, is relative to that day). `build.sh` runs it on every build into a temp folder. `src/tools/write_fixtures.py` writes real rows exported from Supabase to `src/export/` (git-ignored) for `bash src/build.sh --real`.

- `supabase/functions/hae/index.ts`, `supabase/functions/push/index.ts`: Deno edge functions (watch import, web push). Deploy through the Supabase connector or `supabase functions deploy`; both run with `verify_jwt` off and check their own keys. `supabase/migrations/*.sql`: the database side (Vault keys, secret readers, push trigger); apply in the SQL editor.

Setup on a new machine:

```
npm ci
npx playwright install chromium
bash src/build.sh
```

Rules for changes: no em dashes; text in buttons, rows and boxes stays on one line (ellipsis, never wrap); touch targets at least 44 pt; neutral iOS look with color only for meaning; keep the data shape of public.docs compatible; never commit `src/export` or personal data. Add a test to `vv3.js` for every new feature. Push only when `build.sh` prints `ALL TESTS PASS`; CI runs the same script on every push.

## Launch animation
- `#spl` in `src/coach/flying-pig.html` plays once on cold start (about 1.2 s, taps pass through, removed after). iOS launch images in `splash/` are its first frame; after changing the mark or `--bg`, run `node src/tools/make_splash.js` (sizes in `src/tools/splash_sizes.json`). iOS reads launch images only when the app is added to the home screen.
