import type { Metadata } from 'next';
import AccountClient from '@/components/AccountClient';
import { getProfile } from '@/lib/data';
import { dictionarySize } from '@/lib/defs';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { currentPuzzleDate, addDays } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your account' };

export default async function AccountPage() {
  const user = await currentUser();
  const profile = user ? await getProfile(user.id) : null;
  const today = currentPuzzleDate();
  let unlocked: { id: number; label: string }[] = [];
  let history: { amount: number; reason: string; created_at: string }[] = [];
  let badges: { id: string; name: string; description: string; earned: boolean }[] = [];
  let friends: string[] = [];
  let trophies: { kind: string; period: string; place: number | null; amount: number }[] = [];
  const duels = { wins: 0, losses: 0, ties: 0 };
  let wordCount = 0;
  let soundPacks: { id: string; name: string; description: string }[] = [];
  if (user && profile?.username) {
    const db = supabaseAdmin();
    const [u, t, all, mine, f, tr, d, wb, sp] = await Promise.all([
      db.from('unlocks').select('puzzle_id, created_at, puzzles(kind, number, puzzle_date)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
      db.from('token_transactions').select('amount, reason, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(15),
      db.from('badges').select('id, name, description').order('sort'),
      db.from('player_badges').select('badge_id').eq('user_id', user.id),
      db.from('follows').select('profiles!follows_followed_id_fkey(username)').eq('follower_id', user.id),
      db.from('payouts').select('kind, period, place, amount').eq('user_id', user.id).in('kind', ['season', 'weekly', 'marathon']).order('created_at', { ascending: false }),
      db.from('duels').select('status, winner_id').eq('status', 'done').or(`challenger_id.eq.${user.id},opponent_id.eq.${user.id}`),
      db.from('word_book').select('word', { count: 'exact', head: true }).eq('user_id', user.id),
      db.from('owned_items').select('shop_items!inner(id, name, description, type, sort)').eq('user_id', user.id).eq('shop_items.type', 'sound_pack'),
    ]);
    unlocked = (u.data ?? []).map((r: any) => ({
      id: r.puzzle_id,
      label: r.puzzles?.kind === 'bonus' ? 'Bonus Round' : `Puzzle #${r.puzzles?.number} (${r.puzzles?.puzzle_date})`,
    }));
    history = t.data ?? [];
    const earned = new Set((mine.data ?? []).map((b) => b.badge_id));
    badges = (all.data ?? []).map((b) => ({ ...b, earned: earned.has(b.id) }));
    friends = (f.data ?? []).map((r: any) => r.profiles?.username).filter(Boolean).sort();
    trophies = tr.data ?? [];
    for (const r of d.data ?? []) {
      if (!r.winner_id) duels.ties++;
      else if (r.winner_id === user.id) duels.wins++;
      else duels.losses++;
    }
    wordCount = wb.count ?? 0;
    soundPacks = (sp.data ?? [])
      .map((r: any) => r.shop_items)
      .filter(Boolean)
      .sort((a: any, b: any) => a.sort - b.sort)
      .map((i: any) => ({ id: i.id, name: i.name, description: i.description }));
  }
  const canRepair =
    !!profile &&
    ((profile.last_played === addDays(today, -2) && profile.current_streak > 0 && profile.streak_freezes === 0) ||
      (profile.streak_broken_on === today && profile.prev_streak > 0));
  return (
    <div className="page">
      <AccountClient
        email={user?.email ?? null}
        profile={profile}
        unlocked={unlocked}
        history={history}
        archiveMax={addDays(today, -1)}
        archiveMin="2026-11-12"
        badges={badges}
        friends={friends}
        trophies={trophies}
        duels={duels}
        wordCount={wordCount}
        dictSize={await dictionarySize()}
        canRepair={canRepair}
        soundPacks={soundPacks}
      />
    </div>
  );
}
