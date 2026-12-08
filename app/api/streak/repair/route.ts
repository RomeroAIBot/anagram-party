import { json, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

export async function POST() {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const { data, error } = await supabaseAdmin().rpc('repair_streak', { p_user: p.user.id, p_today: currentPuzzleDate() });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
