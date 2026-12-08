import { json, makeCode, rateLimited, readJson, requirePlayer } from '@/lib/api';
import { ensureSeeded } from '@/lib/room';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Host a Live Party Room: a 5-letter code, up to 10 players, one word, one clock.
export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  if (rateLimited('party-create:' + p.user.id, 5, 60_000)) return json({ status: 'slow_down' }, 429);
  const asked = Number((await readJson(req)).seconds);
  const seconds = [120, 180, 300].includes(asked) ? asked : 180;
  await ensureSeeded();
  const db = supabaseAdmin();
  const { data: pick } = await db.rpc('pick_timed_puzzle');
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode(5);
    const { data, error } = await db.from('party_rooms').insert({ code, host_id: p.user.id, room_puzzle_id: pick, seconds }).select('id, code').maybeSingle();
    if (!error && data) {
      await db.from('party_room_players').insert({ room_id: data.id, user_id: p.user.id });
      return json({ status: 'ok', code: data.code });
    }
  }
  return json({ status: 'error' }, 500);
}
