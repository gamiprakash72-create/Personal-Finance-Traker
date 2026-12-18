# Legacy-release fixtures

Real previous releases of the app, used by the migration tests. They are single-file builds (`standalone.html`) that are **run in the browser** to create genuine data in their own storage; the current app then opens that data.

| Folder | What it is | Where it came from |
|---|---|---|
| `legacy-1.3.0/` | Release 1.3.0 | Built with its own `scripts/make-standalone.js` from your original `Personal-Finance-Tracker-1.3.0.zip` (source verified identical) |
| `legacy-1.3.2/` | Release 1.3.2 | `dist-standalone/standalone.html` from your `Personal-Finance-Tracker-1.3.2.zip` |
| `legacy-1.3.3/` | Release 1.3.3 | `dist-standalone/standalone.html` from your `Personal-Finance-Tracker-1.3.3.zip` |

`SHA256SUMS` pins every file; `tests/fixtures-integrity.test.js` fails if one is changed.

**There is no 1.3.4 fixture**: the 1.3.4 project was not available. 1.3.3 is used as the nearest real release (1.3.4 changed no stored data layout, per CHANGELOG.md). To test a real 1.3.4 build, run: `PFT_OLD=/path/to/1.3.4-project node tests/v135-browser-test.js` (the folder must contain `standalone.html`).
