// Local identity check only. No token export, role changes, or trial enablement.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const staging = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
async function verify() {
  const { email, password, key } = JSON.parse(readFileSync(0, 'utf8'));
  if (
    !/^sb_publishable_[\w-]{25,}$/.test(key) ||
    !email ||
    !password ||
    process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0'
  )
    return false;
  const client = createClient(staging, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    },
    global: {
      fetch: (url, options) => {
        const target = new URL(url);
        if (
          target.origin !== staging ||
          !/^\/(auth\/v1\/|rest\/v1\/(novels|episodes)$)/.test(target.pathname)
        )
          throw Error();
        return fetch(url, {
          ...options,
          redirect: 'error',
          signal: AbortSignal.timeout(10000)
        });
      }
    }
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return false;
  try {
    const user = (await client.auth.getUser()).data?.user;
    const claims = (await client.auth.getClaims()).data?.claims;
    if (
      !user?.id ||
      user.is_anonymous ||
      claims?.iss !== staging + '/auth/v1' ||
      claims.sub !== user.id ||
      !claims.session_id ||
      claims.aud !== 'authenticated' ||
      claims.role !== 'authenticated' ||
      !Number.isSafeInteger(claims.exp) ||
      claims.exp <= Date.now() / 1000 ||
      /@example\.invalid$/i.test(user.email)
    )
      return false;
    // The prior operator proof used exactly this work and episode. Read IDs only.
    const work = await client
      .from('novels')
      .select('id')
      .eq('id', 5991)
      .eq('user_id', user.id)
      .maybeSingle();
    const episode = await client
      .from('episodes')
      .select('id')
      .eq('id', 8151)
      .eq('novel_id', 5991)
      .eq('user_id', user.id)
      .maybeSingle();
    if (work.error || episode.error || !work.data || !episode.data)
      return false;
    const again = (await client.auth.getUser()).data?.user;
    if (again?.id !== user.id || claims.exp <= Date.now() / 1000) return false;
    return user.id;
  } finally {
    if ((await client.auth.signOut({ scope: 'local' })).error) throw Error();
  }
}
const uid = await verify().catch(() => false);
if (uid)
  console.log('Staging account verified and signed out. Local UID:', uid);
else {
  console.log('Not verified. No trial granted.');
  process.exitCode = 1;
}
