# Sheet Scanner

Sheet Scanner is a bubble-sheet assessment tool for teachers. You build a quiz or test, print answer sheets, and scan the filled-in sheets with a document camera, a phone, or a scanner. It grades the sheets and gives you the results. Students are identified by a 6-digit ID only, never by name, and everything works offline.

## Download

| Platform | Link |
|---|---|
| **Web app** (iPhone, iPad, Chromebook, any browser; can be installed to the home screen) | [Open Sheet Scanner](https://nickjcherms-debug.github.io/Sheet-scanner/) · [Install instructions](https://nickjcherms-debug.github.io/Sheet-scanner/install.html) |
| **Windows** (installer `.exe`) | [Download the latest Windows installer](https://github.com/nickjcherms-debug/Sheet-scanner/releases/latest) |
| **Android** (phones and tablets) | [Download SheetScanner.apk](https://nickjcherms-debug.github.io/Sheet-scanner/download/SheetScanner.apk) |

## What it does

- **Builds assessments and answer keys**: up to 100 questions (multiple choice, true/false, select all that apply, matching, and short answer scored by the teacher), with sections, point values, partial credit, and optional shuffled A/B versions.
- **Prints answer sheets**: student sheets have a QR code, corner squares and timing marks so they can be read at any angle. It also prints an instructor key PDF. Fit-to-page printing and photocopies work.
- **Scans and grades**:
  - **Document camera or phone camera**: slide a sheet under the camera and it reads automatically when the sheet is in view, still and sharp, with a sound for scored, needs review, or repeat.
  - **Scanner or copier**: upload PDFs or photos in batches.
  - Reads pencil and blue, black, red or green pen, and adjusts to each sheet's lighting.
- **Sends doubtful sheets to Review instead of guessing**: double marks, erasures, light marks, glare, blank answers, and IDs that are unreadable or not on a roster all go to Review, where you confirm each one against a picture of the sheet.
- **Results**: score table, score chart, section scores, question analysis (with the most common wrong answer), CSV export for your gradebook, and printable result slips to hand back.
- **Keeps your work safe**: class rosters, regrading after a key change, automatic backups and restore, and optional sync between devices through your Google account.

## For developers

- `desktop/`: the Windows app (Electron). Build: `npm ci && npm run dist` (see `desktop/build/`). Tests: `xvfb-run -a node test/e2e.js`.
- `mobile/`: the same app for Android (Capacitor) and as an installable web app.
- `.github/workflows/build.yml`: on every push to `main`, builds the signed Android app and publishes the web app and the `.apk` on GitHub Pages.

Signing secrets (repository settings → Secrets → Actions): `ANDROID_KEYSTORE_B64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_PASSWORD`.
Keep a copy of the keystore: Android only accepts updates signed with the same key.
