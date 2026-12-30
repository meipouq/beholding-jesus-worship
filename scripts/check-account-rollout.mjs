// Vercel Ignored Build Step. Exit 0 keeps the current site, exit 1 builds.
// The two RPCs are installed in one transaction. A reserved-name availability
// check tests the production credentials without reading or changing a member.
export async function shouldBuild(env, request = fetch) {
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF !== 'main') return true;
  try {
    const url = new URL(env.SUPABASE_URL || env.VITE_SUPABASE_URL);
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key || url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')) return false;
    const response = await request(new URL('/rest/v1/rpc/worship_accounts', url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        apikey: key,
        ...(key.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + key }),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p: { op: 'available', username: 'quopiem' } }),
    });
    return response.ok && (await response.json()).available === false;
  } catch {
    return false;
  }
}

if (process.argv[1]?.endsWith('check-account-rollout.mjs')) {
  const ready = await shouldBuild(process.env);
  if (!ready) console.log('Keeping current deployment. Check Supabase account migration and server settings.');
  process.exitCode = ready ? 1 : 0;
}
