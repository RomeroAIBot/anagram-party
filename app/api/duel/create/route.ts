import { json, makeCode, readJson, requirePlayer } from '@/lib/api';
import { ensureSeeded } from '@/lib/room';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const stake = Number((await readJson(req)).stake);
  if (![0, 25, 50, 100].includes(stake)) return json({ status: 'invalid' }, 400);
  await ensureSeeded();
  const { data, error } = await supabaseAdmin().rpc('create_duel', { p_user: p.user.id, p_stake: stake, p_code: makeCode(7), p_today: currentPuzzleDate() });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
