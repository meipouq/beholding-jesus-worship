// Run during the Vercel build, where project secrets are available.
import { pathToFileURL } from 'node:url';
// Check for the version that enforces 90-second verification on both actions.
export async function shouldBuild(env, request = fetch, report = () => {}) {
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF !== 'main') return true;
  const fail = reason => {
    report('Account check failed: ' + reason);
    return false;
  };
  const raw = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  if (!raw) return fail('Missing SUPABASE_URL or VITE_SUPABASE_URL.');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key?.trim()) return fail('Missing SUPABASE_SERVICE_ROLE_KEY.');
  if (key !== key.trim()) return fail('Remove surrounding whitespace from SUPABASE_SERVICE_ROLE_KEY.');
  if (!URL.canParse(raw)) return fail('Invalid Supabase project URL.');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co'))
    return fail('Expected an HTTPS Supabase project URL.');
  try {
    const response = await request(new URL('/rest/v1/rpc/worship_accounts', url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        apikey: key,
        ...(key.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + key }),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p: { op: 'version' } }),
    });
    if (!response.ok) return fail('worship_accounts returned HTTP ' + response.status);
    const data = await response.json().catch(() => null);
    return data?.version === 2 || fail('Expected worship_accounts version 2.');
  } catch (error) {
    return fail(error?.name === 'TimeoutError' ? 'Supabase timed out.' : 'Could not reach Supabase.');
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const ready = await shouldBuild(process.env, fetch, console.error);
  process.exitCode = ready ? 0 : 1;
}
