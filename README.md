# Marvel Tracker

The tracker loads movie and series details from `data.js`. Google Sheets stores watched status and planned dates in the **Progress** tab. Once connected, progress changes are queued and synced automatically.

## Set up the Google Sheet

1. Create a Google Sheet for the tracker.
2. Choose **Extensions → Apps Script** and replace the editor contents with [`apps-script/Code.gs`](./apps-script/Code.gs).
3. Run `setup()` and approve the requested permissions. It creates the **Progress** tab and a sync token in Apps Script Script Properties.
4. Copy the token from the execution log. Run `showToken()` later if you need to display it again.
The **Progress** tab is managed by the script; it stores watched status/timestamps and planned dates. Edit the `window.MARVEL_DATA` array in `data.js` and keep each title's `id` stable so it continues matching saved progress. Supply image URLs in `poster_url` or `tile_url` as needed; when `poster_url` is empty, the tracker looks up a Wikipedia thumbnail.

## Deploy the web app

1. In Apps Script, choose **Deploy → New deployment → Web app**.
2. Set **Execute as** to **Me** and **Who has access** to **Anyone**.
3. Deploy, approve access if prompted, and copy the Web app URL ending in `/exec` (not `/dev`).
4. If you edit the Apps Script later, update the deployment to a new version.

The endpoint must be reachable without Google sign-in for GitHub Pages to call it. If your account or organization blocks **Anyone** access, this setup will not work there.

## Publish and connect

1. Keep `index.html`, `data.js`, `icon.svg`, and `apple-touch-icon.png` in the repository root.
2. In the repository, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/(root)`, then save.
3. Open the published site and enter the deployed `/exec` URL and token in **Home → Google Sheets sync**.
4. Choose **Save and sync**. Settings are stored in that browser's local storage. Use **Sync now** to request a refresh immediately.
5. Repeat on each device using the same Sheet, URL, and token.

Changes are uploaded as progress operations; the catalogue is loaded from `data.js`. Only watched status, timestamps, and planned dates are synced to the **Progress** tab. Keep using **Progress backup** for an independent local backup.

## Add the icon on iPhone

Open the GitHub Pages site in Safari, tap **Share → Add to Home Screen**, then add it. Safari uses `apple-touch-icon.png` (180×180) for the home-screen icon.

## Security notes

- The token is a bearer secret: anyone who obtains it can read and change the Sheet data. Do not share or commit it. The tracker stores it only in that browser's local storage, but someone with access to the browser profile can inspect it.
- The web app is publicly reachable so the static site can connect. Reads send the token as a URL parameter for cross-origin JSONP; treat request URLs and logs as credential-bearing. Do not use this setup for sensitive data.
- Sync is automatic while the tracker is open, but concurrent edits to the same title or plan date resolve to whichever operation is applied last. The local queue retries failed uploads. Export a backup before major changes.
