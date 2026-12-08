import { json } from '@/lib/api';
import { getPartyRoom, partyPlayers } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';

// Polled every 2 seconds by players in a room: scoreboard, status and who found what length (never the word).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const user = await currentUser();
  if (!user) return json({ status: 'signin' }, 401);
  const room = await getPartyRoom(url.searchParams.get('code') ?? '');
  if (!room) return json({ status: 'no_room' }, 404);
  const players = await partyPlayers(room.id);
  if (!players.some((p) => p.userId === user.id)) return json({ status: 'not_in_room' }, 403);
  const since = Number(url.searchParams.get('since') ?? 0);
  const { data: events } = await supabaseAdmin()
    .from('party_room_events')
    .select('id, user_id, len')
    .eq('room_id', room.id)
    .gt('id', since)
    .order('id')
    .limit(50);
  const names = new Map(players.map((p) => [p.userId, p.username]));
  return json({
    status: room.status,
    endsAt: room.ends_at,
    startedAt: room.started_at,
    serverNow: new Date().toISOString(),
    players: players.map((p) => ({ username: p.username, flair: p.flair, words: p.words, points: p.points, me: p.userId === user.id, host: p.userId === room.host_id })),
    events: (events ?? []).map((e) => ({ id: e.id, username: names.get(e.user_id) ?? 'Someone', len: e.len, me: e.user_id === user.id })),
  });
}
