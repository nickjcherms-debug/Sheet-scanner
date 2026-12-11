// Google sign-in settings. The apps also read account-config.json from the GitHub Pages site at start-up, so the
// client IDs can be filled in there (mobile/web-src/account-config.json) without rebuilding the Windows app.
// See SETUP-GOOGLE-SIGNIN.md. Desktop client secrets are not confidential for installed apps (Google's own guidance).
window.SS_ACCOUNT = Object.assign({
  webClientId: '',            // OAuth client of type "Web application" (web app, iPhone/iPad, Android)
  desktopClientId: '',        // OAuth client of type "Desktop app" (Windows)
  desktopClientSecret: '',
  redirect: 'https://nickjcherms-debug.github.io/Sheet-scanner/auth.html',
  configUrl: 'https://nickjcherms-debug.github.io/Sheet-scanner/account-config.json'
}, window.SS_ACCOUNT || {});
