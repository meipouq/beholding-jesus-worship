import { createClient } from '@supabase/supabase-js';

// Publishing the new login page before the migration locks out every member.
// Exercise the same read-only operation as the account registration screen.
if (process.env.VERCEL_ENV === 'production') {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!url || !anon || !key) {
    throw Error('Missing production account settings. Check VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY. See supabase/REVIEW.md.');
  }
  if (process.env.SUPABASE_URL && new URL(process.env.SUPABASE_URL).origin !== new URL(url).origin) {
    throw Error('The account server and browser must use the same Supabase project.');
  }
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc('worship_command', { op: 'settings', args: {} });
  if (error || typeof data !== 'boolean') {
    throw Error('Production account service unavailable. Check the project, server key and supabase/admin.sql migration before redeploying.');
  }
}
