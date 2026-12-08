import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import { settleRun, type RunRow } from './modes';

export type DuelView = {
  id: number;
  code: string;
  stake: number;
  status: 'pending' | 'open' | 'playing' | 'done' | 'expired';
  expires_at: string | null;
  challenger: { id: string; username: string };
  opponent: { id: string; username: string } | null;
  winner_id: string | null;
  word: string;
  definition: string;
  total: number;
  runs: RunRow[];
};

/** Loads a duel and settles any run whose clock ran out, so the state is current. */
export async function loadDuel(code: string): Promise<DuelView | null> {
  const db = supabaseAdmin();
  const q = () =>
    db
      .from('duels')
      .select('*, challenger:profiles!duels_challenger_id_fkey(id, username), opponent:profiles!duels_opponent_id_fkey(id, username), room_puzzles(word, definition, total)')
      .eq('code', code.toUpperCase())
      .maybeSingle();
  let { data: d } = await q();
  if (!d) return null;
  const { data: runs } = await db.from('runs').select('*').eq('duel_id', d.id).order('id');
  let changed = false;
  for (const r of (runs ?? []) as RunRow[]) {
    const s = await settleRun(r);
    if (s.finished !== r.finished) changed = true;
  }
  if (d.status === 'open' && d.expires_at && new Date(d.expires_at) < new Date()) {
    await db.rpc('settle_day', { p_day: '1900-01-01' });
    changed = true;
  }
  let fresh = runs as RunRow[];
  if (changed) {
    ({ data: d } = await q());
    fresh = ((await db.from('runs').select('*').eq('duel_id', d!.id).order('id')).data ?? []) as RunRow[];
  }
  return {
    id: d!.id,
    code: d!.code,
    stake: d!.stake,
    status: d!.status,
    expires_at: d!.expires_at,
    challenger: d!.challenger,
    opponent: d!.opponent,
    winner_id: d!.winner_id,
    word: d!.room_puzzles.word,
    definition: d!.room_puzzles.definition,
    total: d!.room_puzzles.total,
    runs: fresh,
  };
}
