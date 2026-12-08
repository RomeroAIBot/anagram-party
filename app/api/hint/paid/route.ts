import { json, rateLimited, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

// Paid hints on the daily puzzle (or an unlocked archive day): letter 10, starts 15, reveal 25.
export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const body = await readJson(req);
  const puzzleId = Number(body.puzzleId);
  const tier = String(body.tier);
  if (!puzzleId || !['letter', 'starts', 'reveal'].includes(tier)) return json({ status: 'invalid' }, 400);
  if (rateLimited('paidhint:' + p.user.id, 10, 60_000)) return json({ status: 'slow_down' }, 429);
  const { data, error } = await supabaseAdmin().rpc('paid_hint', { p_user: p.user.id, p_puzzle: puzzleId, p_today: currentPuzzleDate(), p_tier: tier });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
