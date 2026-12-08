import type { Metadata } from 'next';
import Link from 'next/link';
import ShopClient from '@/components/ShopClient';
import { SHOW_SOUND_PACKS } from '@/lib/catalog';
import { getProfile } from '@/lib/data';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { addDays, currentPuzzleDate } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Token Shop' };

export default async function ShopPage() {
  const user = await currentUser();
  const profile = user ? await getProfile(user.id) : null;
  if (!user || !profile?.username) {
    return (
      <div className="page">
        <h1>Token Shop</h1>
        <p>
          Party Tokens are for players with an account. <Link href="/account">Sign in or create a free account</Link> to start earning them.
        </p>
      </div>
    );
  }
  const db = supabaseAdmin();
  // Sound packs stay hidden until at least two are ready.
  let itemQuery = db.from('shop_items').select('id, type, name, description, price, data').eq('active', true);
  if (!SHOW_SOUND_PACKS) itemQuery = itemQuery.neq('type', 'sound_pack');
  const [{ data: items }, { data: owned }] = await Promise.all([
    itemQuery.order('sort'),
    db.from('owned_items').select('item_id').eq('user_id', user.id),
  ]);
  const today = currentPuzzleDate();
  return (
    <div className="page">
      <ShopClient
        items={items ?? []}
        owned={(owned ?? []).map((o) => o.item_id)}
        profile={{ tokens: profile.tokens, streak_freezes: profile.streak_freezes, equipped_theme: profile.equipped_theme, equipped_flair: profile.equipped_flair, equipped_sound: profile.equipped_sound }}
        archiveMin="2026-11-12"
        archiveMax={addDays(today, -1)}
      />
    </div>
  );
}
