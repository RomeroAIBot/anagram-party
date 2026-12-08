import { json, readJson, requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const body = await readJson(req);
  const type = String(body.type ?? '');
  const item = body.item ? String(body.item) : null;
  const { data, error } = await supabaseAdmin().rpc('equip_item', { p_user: p.user.id, p_type: type, p_item: item });
  if (error) return json({ status: 'error' }, 500);
  return json(data);
}
