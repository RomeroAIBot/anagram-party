import { json, readJson, requirePlayer } from '@/lib/api';
import { getPartyRoom } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const code = String((await readJson(req)).code ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 5) return json({ status: 'invalid' }, 400);
  const room = await getPartyRoom(code);
  if (!room) return json({ status: 'no_room' }, 404);
  const db = supabaseAdmin();
  const { data: existing } = await db.from('party_room_players').select('user_id').eq('room_id', room.id).eq('user_id', p.user.id).maybeSingle();
  if (existing) return json({ status: 'ok', code: room.code });
  if (room.status === 'done') return json({ status: 'done' }, 400);
  const { count } = await db.from('party_room_players').select('user_id', { count: 'exact', head: true }).eq('room_id', room.id);
  if ((count ?? 0) >= 10) return json({ status: 'full' }, 400);
  await db.from('party_room_players').insert({ room_id: room.id, user_id: p.user.id });
  return json({ status: 'ok', code: room.code });
}
