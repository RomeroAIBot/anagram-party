import { json, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const code = String((await readJson(req)).code ?? '').toUpperCase();
  if (!/^[A-Z]{5,8}$/.test(code)) return json({ status: 'invalid' }, 400);
  const { data, error } = await supabaseAdmin().rpc('accept_duel', { p_user: p.user.id, p_code: code, p_today: currentPuzzleDate() });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
