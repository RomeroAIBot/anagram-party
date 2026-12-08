import { json, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const item = String((await readJson(req)).item ?? '');
  if (!/^[a-z_]{3,40}$/.test(item)) return json({ status: 'invalid' }, 400);
  const { data, error } = await supabaseAdmin().rpc('buy_item', { p_user: p.user.id, p_item: item });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
