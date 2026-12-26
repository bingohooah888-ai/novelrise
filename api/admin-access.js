import { createClient } from '@supabase/supabase-js';
import { requireAdmin } from './_lib/admin-auth.js';
import {
  isolatedTextTarget,
  createIsolatedTextDelegation,
  accountingBearer
} from './_lib/ai/isolated-text-delegation.js';

export function createAdminAccessHandler({
  env: configuredEnv = process.env,
  createClientImpl = createClient
} = {}) {
  let supabase;
  return async function handler(req, res) {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ error: 'Method Not Allowed' });
    }
    let service,
      env = configuredEnv;
    if (env.NOVELIGHT_AI_ISOLATED_TEXT_ENABLED !== 'true') {
      supabase ||= createClientImpl(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      });
      service = supabase;
    }
    if (env.NOVELIGHT_AI_ISOLATED_TEXT_ENABLED === 'true') {
      try {
        isolatedTextTarget(env);
        const token = /^Bearer (\S{16,4096})$/.exec(
          req.headers?.authorization || ''
        )?.[1];
        const delegation = createIsolatedTextDelegation({
          env,
          createClient: createClientImpl,
          sourceToken: token,
          financialToken: accountingBearer(req),
          financialActorIds: JSON.parse(env.NOVELIGHT_AI_TEXT_POLICY || 'null')
            ?.actorIds
        });
        const binding = await delegation.verify({ purpose: 'admin-access' });
        service = delegation.sourceService;
        env = { ...env, NOVELIGHT_ADMIN_USER_IDS: binding.sourceActorId };
      } catch {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }
    const admin = await requireAdmin({ req, res, supabase: service, env });
    if (!admin) return;

    return res.status(200).json({ admin: true });
  };
}
export default createAdminAccessHandler();
