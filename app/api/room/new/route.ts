import { json, rateLimited, clientKey } from '@/lib/api';
import { newRoomPuzzle } from '@/lib/room';
import { currentUser } from '@/lib/supabase/server';

// Starts a new random Practice puzzle. Progress on the old one is wiped. 3 free a day, then 20 tokens.
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return json({ status: 'signed_out' }, 401);
  if (rateLimited('room-new:' + clientKey(req, user.id), 20, 60_000)) return json({ status: 'slow_down' }, 429);
  const body = await req.json().catch(() => ({}));
  const data = await newRoomPuzzle(user.id, body?.pay === true).catch(() => ({ status: 'error' }));
  return json(data, data.status === 'error' ? 500 : 200);
}
