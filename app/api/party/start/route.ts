import { json, readJson, requirePlayer } from '@/lib/api';
import { getPartyRoom } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Host starts the clock. A 3-second count-in gives everyone's screen time to catch up.
export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const room = await getPartyRoom(String((await readJson(req)).code ?? ''));
  if (!room) return json({ status: 'no_room' }, 404);
  if (room.host_id !== p.user.id) return json({ status: 'not_host' }, 403);
  if (room.status !== 'lobby') return json({ status: room.status }, 400);
  const start = new Date(Date.now() + 3000);
  const ends = new Date(start.getTime() + room.seconds * 1000);
  await supabaseAdmin().from('party_rooms').update({ status: 'playing', started_at: start.toISOString(), ends_at: ends.toISOString() }).eq('id', room.id).eq('status', 'lobby');
  return json({ status: 'ok' });
}
