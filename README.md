# Marvel Tracker (v2)

The tracker loads movie and series details from `data.js` and the researched Heroes roster and movie appearance mappings from `hero.js`. Google Sheets stores watched status, episode progress, planned dates, ratings, notes and rewatch counts in the **Progress** tab. Once connected, progress changes are queued and synced automatically.

## What's new in v2

- **iPhone app feel:** a bottom tab bar, safe-area padding for the notch and home bar, 16px inputs (Safari doesn't zoom), a web manifest and an offline service worker. Add it to the Home Screen and it opens full-screen.
- **Themes:** Auto (follows the phone), Light or Dark. Use the theme button in the header.
- **Up next:** the next unwatched MCU titles, with a **Release order / Story order** toggle (remembered on the device). Story order displays the full MCU sequence as a curving, alternating poster-led timeline without phase sections.
- **Quick pick:** pick a random unwatched title that fits the time you have.
- **Episode tracking:** series details include episode checkboxes and estimated episode times. Cards show a thin progress line below the poster and the watched episode count beside the status; episode progress and the latest episode watch date sync through the Progress sheet.
- **Ratings, notes and rewatches:** open any title to give it 1–5 stars, add a note (500 characters) and count rewatches. Cards show your rating and rewatch count.
- **More ways to browse:** sort by highest rated, shortest or longest runtime, or A–Z. Filter by rated, watched but unrated, 4★ and up, has notes, or rewatched. Search covers title, year, phase, universe and your notes.
- **Stats tab:** watch streak and best streak, watch time logged and left, 7-day and monthly counts, average rating, progress rings per phase and saga, Doomsday-essentials progress, progress per universe, a ratings chart and your top rated titles.
- **Backups as files:** Download file and Import file buttons next to the existing text-box backup. Backups include ratings, notes, rewatches and watched dates.
- **Code.gs v4:** adds synced episode history with a watch date for each logged episode. Episodes watched on the same day share a timeline card; episodes from different days get separate cards. It validates every operation, uses constant-time token comparison, and writes notes and episode data as plain text.

## Set up the Google Sheet

1. Create a Google Sheet for the tracker.
2. Choose **Extensions → Apps Script** and replace the editor contents with [`apps-script/Code.gs`](./apps-script/Code.gs).
3. Run `setup()` and approve the requested permissions. It creates the **Progress** tab and a sync token in Apps Script Script Properties.
4. Copy the token from the execution log. Run `showToken()` later if you need to display it again.

**Upgrading from v1:** paste the new `Code.gs`, run `setup()` once (it only adds the three new columns), then **Deploy → Manage deployments → Edit → New version**. Until you do this, the app still works: watched status and plans sync as before, and ratings and notes stay on that device only.

**Enabling episode sync:** paste the current `Code.gs`, run `setup()` once to add the episode columns, then deploy a new version of the Web App. Episode dates are stored separately, so Episode 1 and Episode 2 can appear on different days in the timeline.

The **Progress** tab is managed by the script; it stores watched status/timestamps, episode progress, planned dates, ratings, notes and rewatch counts. Edit the `window.MARVEL_DATA` array in `data.js` and keep each title's `id` stable so it continues matching saved progress. Series can specify an `episodes` count; episode runtimes are estimated from the total `minutes`. Supply image URLs in `poster_url` or `tile_url` as needed; when `poster_url` is empty, the tracker looks up a Wikipedia thumbnail. `poster-links.html` is unchanged and still helps you fill in missing artwork links.

## Deploy the web app

1. In Apps Script, choose **Deploy → New deployment → Web app**.
2. Set **Execute as** to **Me** and **Who has access** to **Anyone**.
3. Deploy, approve access if prompted, and copy the Web app URL ending in `/exec` (not `/dev`).
4. If you edit the Apps Script later, update the deployment to a new version.

The endpoint must be reachable without Google sign-in for a static host to call it. If your account or organization blocks **Anyone** access, this setup will not work there.

## Publish and connect

1. Keep `index.html`, `data.js`, `manifest.json`, `service-worker.js` and the icon files (`icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`) together in the site root, served over HTTPS. A service worker needs HTTPS or localhost.
2. Open the published site and enter the deployed `/exec` URL and token in **Home → Google Sheets sync**.
3. Choose **Save and sync**. Settings are stored in that browser's local storage. Use **Sync now** to request a refresh immediately.
4. Repeat on each device using the same Sheet, URL, and token.

Changes are uploaded as progress operations; the catalogue is loaded from `data.js`. Watched status, timestamps, planned dates, ratings, notes and rewatch counts are synced to the **Progress** tab. Keep using **Progress backup** for an independent local backup.

When you change `index.html`, `data.js` or `hero.js`, increment `CACHE_NAME` in `service-worker.js` so installed copies pick up the update.

## Add the icon on iPhone

Open the site in Safari, tap **Share → Add to Home Screen**, then add it. Safari uses `apple-touch-icon.png` (180×180) for the home-screen icon.

## Security notes

- The token is a bearer secret: anyone who obtains it can read and change the Sheet data, **including your ratings and notes**. Do not share or commit it. The tracker stores it only in that browser's local storage, but someone with access to the browser profile can inspect it. `rotateToken()` in Code.gs issues a new one.
- The web app is publicly reachable so the static site can connect. Reads send the token as a URL parameter for cross-origin JSONP; treat request URLs and logs as credential-bearing. Do not use this setup for sensitive data, and keep private details out of notes.
- Sync is automatic while the tracker is open, but concurrent edits to the same title or plan date resolve to whichever operation is applied last. The local queue retries failed uploads. Export a backup before major changes.
- The service worker caches only this site's own files. Sheet sync, Wikipedia and poster requests always go to the network.
