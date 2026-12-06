import { createClient } from '@supabase/supabase-js';
import { createNovemberContestReaderHandler } from './_lib/november-contest-reader.js';

import { contestStagingBinding } from './staging-browser-config.js';

let productionHandler;

export default function handler(req, res) {
  const preview = process.env.VERCEL_ENV === 'preview';
  const binding = preview ? contestStagingBinding() : null;
  if (preview && !binding) return res.status(503).json({ ok: false, error: 'CONTEST_READING_DISABLED' });
  if (!productionHandler) {
    const secret = process.env.NOVELIGHT_CONTEST_GUEST_SIGNING_SECRET;
    const validSecret =
      typeof secret === 'string' &&
      Buffer.byteLength(secret, 'utf8') >= 32 &&
      secret !== process.env.SUPABASE_SECRET_KEY;
    productionHandler = createNovemberContestReaderHandler({
      enabled:
        process.env.NOVELIGHT_CONTEST_READING_ENABLED === 'true' && validSecret,
      guestSecret: secret,
      allowedOrigin:
        binding?.origin || process.env.NOVELIGHT_CONTEST_ALLOWED_ORIGIN || 'https://novelight.jp',
      serviceClient:
        validSecret &&
        process.env.SUPABASE_URL &&
        process.env.SUPABASE_SECRET_KEY
          ? createClient(
              process.env.SUPABASE_URL,
              process.env.SUPABASE_SECRET_KEY,
              {
                auth: { autoRefreshToken: false, persistSession: false }
              }
            )
          : null
    });
  }
  return productionHandler(req, res);
}
