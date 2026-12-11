# Sheet Scanner

Bubble-sheet assessment scanner and grader for teachers. Student IDs only, no names.

- `desktop/` – Windows app (Electron). Build: `npm ci && npm run dist` (see `desktop/build/`).
- `mobile/` – the same app for Android phones/tablets (Capacitor) and as an installable web app for iPhone, iPad and Chromebooks.
- `.github/workflows/build.yml` – builds the signed Android app and publishes the web app and the `.apk` download on GitHub Pages.

Teachers install from the Pages site's `install.html`.

Signing secrets (repository settings → Secrets → Actions): `ANDROID_KEYSTORE_B64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_PASSWORD`.
Keep a copy of the keystore: Android only accepts updates signed with the same key.
