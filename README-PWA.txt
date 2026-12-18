Personal Finance Tracker - install as an Android app (PWA)

1. Upload this whole folder to any HTTPS static host (GitHub Pages, Netlify, Cloudflare Pages, your own server).
   Browsers only allow installing / offline caching from https:// (or http://localhost). Opening index.html
   straight from a file still works as a normal page, but cannot be installed.
2. Open the site once in Chrome on Android while online. Wait a few seconds for it to finish caching.
3. Chrome menu (three dots) > "Install app" (or "Add to Home screen"). The icon appears on the home screen and
   the app opens full screen, also offline.

Your data lives in this browser's IndexedDB for that site address. A different address (or the file opened from
disk) is a different storage area: move data between them with Settings > Backup / Restore.

Releasing an update: edit the files, change VERSION at the top of sw.js (e.g. 1.0.0 -> 1.0.1) and upload. Installed
apps show an "Update" button; the user's data is never touched.
