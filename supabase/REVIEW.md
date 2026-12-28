# Worship team administration

## Review without changing the live app

Run `npm test` for the isolated PostgreSQL and account API checks and `npm run build` for the client and server type checks. These tests use fixtures. A Vite preview alone does not run Vercel functions. Use a separate Vercel preview and a disposable Supabase project for integration testing. Never attach a preview to the production database.

| Account | Where to go | What to check |
| --- | --- | --- |
| Member | Login → Forgot password? | Request a private code, then set a new password. No administration menu appears. |
| Admin | More → Admin Panel → Requests | Check the requester’s identity privately, select Issue private code and confirm with your own password. Deliver the code directly. |
| Super Admin | Admin Panel → Members | Find an activated member, select Promote to Admin and enter your own password. The member signs in again. |
| Super Admin | Activity and Settings | Check the latest 100 administrative events and control registration. Registration starts closed. |

A reset code works once for 10 minutes and permits five guesses. Another admin cannot reset an admin. Only the Super Admin can do that. Account status and request counts refresh while online. Alerts are in-app. Recovery codes never go into push notifications, email, or activity logs. The person issuing the code must deliver it privately. Super Admin recovery requires the database owner.

## Before any production rollout

1. Confirm that the project is dedicated to this app. Review existing policies, triggers, columns, other integrations and backups. The migration replaces policies on the named team tables and retires all old password verifiers. Test restoring the backup in isolation. Do not run the old setup scripts against production.
2. Verify the original member identity independently with the team and database owner. In the SQL editor, use the read-only lookup at the top of `owner.sql`. Confirm the ID belongs to the existing johnmiko record. Resolve duplicate usernames or missing directory links before continuing.
3. Configure the same Supabase project in the client and server. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Store SUPABASE_SERVICE_ROLE_KEY only as a server secret. Disable public Auth signups outside the app and configure the email/password provider. The app uses opaque internal Auth identifiers for username login. No email delivery is configured. Rotate the previously embedded push signing key. Set VAPID_PRIVATE_KEY on the server, and use its matching public key for VAPID_PUBLIC_KEY and VITE_VAPID_PUBLIC_KEY. Existing push subscribers may have to subscribe again.
4. Test the full process in isolation first. Schedule a maintenance window and notify the team that old passwords will stop working. Coordinate deployment of the new code with `admin.sql`. Verify the project and backup before running it. The old and new login paths cannot run against the same upgraded schema. If an upgrade fails, stop and review errors. Restore the matching backup and application release together if a rollback is necessary.
5. Run `owner.sql` with the verified member ID privately in the SQL editor. Use the resulting one-time code within 10 minutes through Login → Forgot password? → I already have a code. Enter johnmiko and choose a new password. This binds Supabase Auth to the same team record and preserves its assignments. Do not register another profile. Keep the private result out of chat and source control.
6. Check role restrictions with three separate browsers. Verify first activation, repeat reset, wrong and expired code rejection, approval, demotion, session revocation, suspension, restoration and sign-out. Test permanent deletion only on a disposable sample. Check that existing assignments still refer to the same member IDs. Review database policies and Supabase Auth rate limits before onboarding the rest of the team.
7. Each existing member needs a verified first-time reset. After signing in online and syncing, members can reopen cached content offline. Administrative actions require a fresh online session. Previously downloaded device data cannot be remotely erased while offline.
