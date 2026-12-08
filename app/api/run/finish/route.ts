import { json, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Ends a run (time up, or the player stops early) and pays out.
export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const runId = Number((await readJson(req)).runId);
  if (!runId) return json({ status: 'invalid' }, 400);
  const { data, error } = await supabaseAdmin().rpc('finish_run', { p_run: runId, p_user: p.user.id });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
