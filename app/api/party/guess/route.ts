import { json, rateLimited, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const body = await readJson(req);
  const roomId = Number(body.roomId);
  const word = String(body.word ?? '').toLowerCase().trim();
  if (!roomId || !/^[a-z]{1,15}$/.test(word)) return json({ status: 'invalid' }, 400);
  if (rateLimited(p.user.id)) return json({ status: 'slow_down' }, 429);
  const { data, error } = await supabaseAdmin().rpc('party_submit', { p_user: p.user.id, p_room: roomId, p_word: word });
  if (error) return json({ status: 'error' }, 500);
  return json({ ...data, saved: true });
}
