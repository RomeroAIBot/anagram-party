import { json, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Follow or unfollow a player by username. The Friends board shows people you follow.
export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const body = await readJson(req);
  const name = String(body.username ?? '').trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return json({ status: 'invalid' }, 400);
  const db = supabaseAdmin();
  const { data: other } = await db.from('profiles').select('id, username').ilike('username', name).maybeSingle();
  if (!other) return json({ status: 'not_found' }, 404);
  if (other.id === p.user.id) return json({ status: 'self' }, 400);
  if (body.unfollow) {
    await db.from('follows').delete().eq('follower_id', p.user.id).eq('followed_id', other.id);
    return json({ status: 'unfollowed', username: other.username });
  }
  const { count } = await db.from('follows').select('followed_id', { count: 'exact', head: true }).eq('follower_id', p.user.id);
  if ((count ?? 0) >= 200) return json({ status: 'too_many' }, 400);
  await db.from('follows').upsert({ follower_id: p.user.id, followed_id: other.id }, { onConflict: 'follower_id,followed_id', ignoreDuplicates: true });
  return json({ status: 'followed', username: other.username });
}
