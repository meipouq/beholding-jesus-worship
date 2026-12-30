# Google sign-in for the worship app

Username and password access stays available. The Google option appears only when the server has a client ID and can reach the Google account function in Supabase.

## Enable it

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/clients). Choose the church's Google Cloud project or create one. If prompted, finish Branding and Audience. For personal Gmail users choose External and add your own email under Test users while testing.
2. Open **Clients**. Look for a Web application client for this site. If none exists, select **Create client → Web application**. Under **Authorized JavaScript origins**, add `https://beholding-jesus-worship-team.vercel.app`. Add any custom site origin separately. Use the exact origin without a path. This popup flow needs no redirect URI.
3. Copy the **Client ID** ending in `.apps.googleusercontent.com`. Keep any client secret private. The app does not use it.
4. In Supabase SQL Editor, select the worship app project and run [supabase_google.sql](./supabase_google.sql) after the existing account and recovery migration. Leave the existing accounts and recovery setup in place. The script adds two private tables and a server-only function.
5. In the Vercel worship project, open **Settings → Environment Variables**. Add `GOOGLE_CLIENT_ID` for Production with the copied client ID. Keep the existing Supabase and Gmail settings.
6. Deploy the version containing these changes. For a local test use Vercel dev with a separate test database and register its localhost origin in Google.
7. Test with your own account before opening access to the team. Check the Google project's Audience settings and publish when ready for external users.

## Verify

- Existing member — sign in with your username, then go to **Profile → Sign-in & security → Connect Google**. Choose Google and confirm your current worship password. Sign out and use Google to check that your profile and permissions are unchanged. This leaves the existing recovery email in place.
- New member — select Google, review the name and photo, choose a username and ministry role, then select **Complete registration**. The account starts as a member. The verified Google email is the recovery address. **Profile → Set up a password** uses the existing email code flow.
- Use verified Gmail or Google Workspace accounts. Google sign-in requires internet. A matching email alone never grants access to an existing profile. If you already have a worship account with a different email, connect from Profile first to avoid creating a second account.
- After 15 minutes or if another tab starts Google sign-in, refresh to get a new sign-in challenge. Never send passwords, Google tokens, or service keys in chat.

[Google client setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) · [Google ID token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
