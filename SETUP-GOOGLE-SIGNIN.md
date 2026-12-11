# Set up "Sign in with Google" for Sheet Scanner (one time, about 15 minutes)

Sheet Scanner keeps each teacher's assessments, answer keys, templates and settings in a private app file in that
teacher's own Google Drive. Google needs to know the app exists before anyone can sign in, so whoever runs the
project (you) creates two free "OAuth clients" once. Nothing here costs money, and no server is needed.

Use a **personal Google account** for these steps if your district account isn't allowed to create Google Cloud projects.

## 1. Create the project
1. Go to <https://console.cloud.google.com/> and sign in.
2. Top bar → project picker → **New project** → name it `Sheet Scanner` → **Create**, then select it.

## 2. Turn on the Google Drive API
**APIs & Services → Library** → search **Google Drive API** → **Enable**.

## 3. Describe the app (consent screen)
Open **Google Auth Platform** (APIs & Services → OAuth consent screen) → **Get started**.
- App name: `Sheet Scanner`. User support email: your email.
- Audience: **External**.
- Contact email: your email. Agree and **Create**.

Then:
- **Branding → Authorized domains** → add `nickjcherms-debug.github.io` → Save.
- **Data access → Add or remove scopes** → tick `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`, and
  `.../auth/drive.appdata` (type `drive.appdata` in the filter) → **Update** → **Save**.
- **Audience**: while the app is in **Testing**, add yourself and colleagues under **Test users**. In Testing mode,
  Google signs people out every 7 days. When it works, press **Publish app** so sign-ins last. These scopes usually
  don't need a Google review, but Google decides that when you publish.

## 4. Create the two clients
**Clients → Create client**:

**A. Web application** (used by the web app, iPhone/iPad and the Android app)
- Name: `Sheet Scanner web`
- Authorized JavaScript origins: `https://nickjcherms-debug.github.io`
- Authorized redirect URIs: `https://nickjcherms-debug.github.io/Sheet-scanner/auth.html`
- **Create** → copy the **Client ID**.

**B. Desktop app** (used by the Windows app)
- Application type: **Desktop app**, name `Sheet Scanner Windows` → **Create**
- Copy the **Client ID** and **Client secret**. (For installed apps Google does not treat this secret as private.)

## 5. Put the IDs in the repository
Edit `mobile/web-src/account-config.json` on GitHub:

```json
{
  "webClientId": "PASTE-WEB-CLIENT-ID.apps.googleusercontent.com",
  "desktopClientId": "PASTE-DESKTOP-CLIENT-ID.apps.googleusercontent.com",
  "desktopClientSecret": "PASTE-DESKTOP-CLIENT-SECRET"
}
```

Commit. The GitHub Action republishes the site. Every copy of the app (Windows, Android, web) reads this file when it
starts, so you don't need to reinstall anything. The Windows app needs internet the first time it starts after this.

## 6. Try it
Settings → **Google account** → **Sign in with Google**. You should see your name and "Assessments synced just now".

## If a school account is blocked
"Access blocked: your administrator…" means SBCUSD's Google Workspace doesn't allow unreviewed apps. Ask district IT to
allow the app by its Web and Desktop client IDs (Google Admin → Security → API controls → App access control), or sign
in with a personal Google account.
