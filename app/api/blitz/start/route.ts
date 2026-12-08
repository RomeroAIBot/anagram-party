import { json, readJson, requirePlayer } from '@/lib/api';
import { ensureSeeded } from '@/lib/room';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

// Free Blitz once a day, or a Bonus Blitz for 40 tokens. 60 or 90 seconds.
export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const body = await readJson(req);
  const kind = body.bonus ? 'bonus_blitz' : 'blitz';
  const seconds = Number(body.seconds) === 60 ? 60 : 90;
  await ensureSeeded();
  const { data, error } = await supabaseAdmin().rpc('start_run', { p_user: p.user.id, p_kind: kind, p_seconds: seconds, p_today: currentPuzzleDate() });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
