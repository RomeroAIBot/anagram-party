import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import { readData } from './datafile';
import { ensureSeeded, getRoomRow, roomToPublic, type RoomPuzzleRow } from './room';
import { lengthHistogram, scramble } from './scoring';
import { addDays, currentPuzzleDate } from './time';
import type { PublicPuzzle } from './data';

// ---------- Weeks (Monday to Sunday, on the 1:00 AM Eastern puzzle date) ----------
export function weekStartOf(date: string): string {
  const dow = new Date(date + 'T12:00:00Z').getUTCDay(); // 0 Sunday
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}
export function currentWeekStart() {
  return weekStartOf(currentPuzzleDate());
}

// ---------- Timed runs ----------
export type RunRow = {
  id: number;
  user_id: string;
  kind: 'blitz' | 'bonus_blitz' | 'duel';
  room_puzzle_id: number;
  duel_id: number | null;
  seconds: number;
  play_date: string;
  started_at: string;
  ends_at: string;
  found: string[];
  words: number;
  points: number;
  cost: number;
  payout: number;
  finished: boolean;
};

/** Finishes any run whose clock ran out (the player may have closed the page). */
export async function settleRun(run: RunRow): Promise<RunRow> {
  if (run.finished || new Date(run.ends_at).getTime() > Date.now()) return run;
  const db = supabaseAdmin();
  await db.rpc('finish_run', { p_run: run.id, p_user: null });
  const { data } = await db.from('runs').select('*').eq('id', run.id).maybeSingle();
  return (data as RunRow) ?? run;
}

export async function getActiveRun(userId: string, kinds: RunRow['kind'][]): Promise<RunRow | null> {
  const { data } = await supabaseAdmin()
    .from('runs')
    .select('*')
    .eq('user_id', userId)
    .in('kind', kinds)
    .eq('finished', false)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const run = await settleRun(data as RunRow);
  return run.finished ? null : run;
}

export async function runPuzzle(run: RunRow): Promise<PublicPuzzle | null> {
  const row = await getRoomRow(run.room_puzzle_id);
  return row ? { ...roomToPublic(row), id: run.id, kind: 'room' } : null;
}

export async function lastFinishedRun(userId: string, kinds: RunRow['kind'][]) {
  const { data } = await supabaseAdmin()
    .from('runs')
    .select('*, room_puzzles(word, definition, total)')
    .eq('user_id', userId)
    .in('kind', kinds)
    .eq('finished', true)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as (RunRow & { room_puzzles: { word: string; definition: string; total: number } }) | null;
}

export type ModeBoardRow = { username: string; flair: string | null; lifetime_points: number; words: number; points: number; extra?: string };

/** Best Blitz run per player this week (free and bonus). */
export async function blitzBoard(week: string): Promise<ModeBoardRow[]> {
  const { data } = await supabaseAdmin()
    .from('runs')
    .select('words, points, user_id, profiles!inner(username, equipped_flair, lifetime_points)')
    .in('kind', ['blitz', 'bonus_blitz'])
    .eq('finished', true)
    .gte('play_date', week)
    .lte('play_date', addDays(week, 6))
    .not('profiles.username', 'is', null)
    .order('words', { ascending: false })
    .order('points', { ascending: false })
    .limit(300);
  const best = new Map<string, ModeBoardRow>();
  for (const r of (data ?? []) as any[]) {
    if (best.has(r.user_id)) continue;
    best.set(r.user_id, { username: r.profiles.username, flair: r.profiles.equipped_flair, lifetime_points: r.profiles.lifetime_points, words: r.words, points: r.points });
  }
  return [...best.values()].slice(0, 50);
}

// ---------- Mystery Word ----------
export async function getMystery(day: string): Promise<{ row: RoomPuzzleRow; puzzle: PublicPuzzle } | null> {
  await ensureSeeded();
  const { data: id } = await supabaseAdmin().rpc('mystery_for', { p_day: day });
  if (!id) return null;
  const row = await getRoomRow(Number(id));
  if (!row) return null;
  return {
    row,
    puzzle: {
      id: row.id,
      kind: 'room',
      date: day,
      number: null,
      letters: scramble(row.word, row.id * 104729),
      definition: row.definition,
      partOfSpeech: row.part_of_speech,
      tier: row.tier,
      total: 1,
      sourceLength: row.word.length,
      lengths: { [row.word.length]: 1 },
      fullCount: 1,
      minLength: row.word.length,
      live: false,
    },
  };
}

export async function mysteryBoard(day: string) {
  const { data } = await supabaseAdmin()
    .from('mystery_plays')
    .select('reveals, guesses, started_at, solved_at, profiles!inner(username, equipped_flair, lifetime_points)')
    .eq('day', day)
    .not('solved_at', 'is', null)
    .not('profiles.username', 'is', null)
    .limit(300);
  return ((data ?? []) as any[])
    .map((r) => ({
      username: r.profiles.username as string,
      flair: r.profiles.equipped_flair as string | null,
      lifetime_points: r.profiles.lifetime_points as number,
      reveals: (r.reveals as number[]).length,
      guesses: r.guesses as number,
      seconds: Math.round((new Date(r.solved_at).getTime() - new Date(r.started_at).getTime()) / 1000),
    }))
    .sort((a, b) => a.reveals - b.reveals || a.seconds - b.seconds)
    .slice(0, 50);
}

// ---------- Weekly Marathon ----------
let marathonPool: any[] | null = null;
export async function ensureMarathonWeek(week: string) {
  const db = supabaseAdmin();
  const { data } = await db.from('marathon_weeks').select('*').eq('week_start', week).maybeSingle();
  if (data) return data;
  marathonPool ??= readData<any[]>('marathon.json');
  const index = Math.floor((new Date(week + 'T12:00:00Z').getTime() - Date.UTC(2026, 11, 7, 12)) / (7 * 86400000));
  const pick = marathonPool[((index % marathonPool.length) + marathonPool.length) % marathonPool.length];
  await db.from('marathon_weeks').upsert({ week_start: week, ...pick }, { onConflict: 'week_start', ignoreDuplicates: true });
  const again = await db.from('marathon_weeks').select('*').eq('week_start', week).maybeSingle();
  return again.data;
}

export function marathonToPublic(row: any): PublicPuzzle {
  const seed = Number(row.week_start.replace(/-/g, '')) % 100000;
  return {
    id: seed,
    kind: 'room',
    date: row.week_start,
    number: null,
    letters: scramble(row.word, seed * 31),
    definition: row.definition,
    partOfSpeech: row.part_of_speech,
    tier: 'hard',
    total: row.total,
    sourceLength: row.word.length,
    lengths: lengthHistogram(row.answers),
    fullCount: row.full_anagrams.length,
    minLength: 4,
    live: false,
  };
}

// ---------- Live Party Rooms ----------
export async function getPartyRoom(code: string) {
  const db = supabaseAdmin();
  const { data: room } = await db.from('party_rooms').select('*').eq('code', code.toUpperCase()).maybeSingle();
  if (!room) return null;
  if (room.status === 'playing' && room.ends_at && new Date(room.ends_at).getTime() + 2000 < Date.now()) {
    await db.from('party_rooms').update({ status: 'done' }).eq('id', room.id).eq('status', 'playing');
    room.status = 'done';
  }
  return room as {
    id: number;
    code: string;
    host_id: string;
    room_puzzle_id: number;
    status: 'lobby' | 'playing' | 'done';
    seconds: number;
    started_at: string | null;
    ends_at: string | null;
  };
}

export async function partyPlayers(roomId: number) {
  const { data } = await supabaseAdmin()
    .from('party_room_players')
    .select('user_id, words, points, found, last_found_at, profiles!inner(username, equipped_flair, lifetime_points)')
    .eq('room_id', roomId)
    .order('words', { ascending: false })
    .order('points', { ascending: false });
  return ((data ?? []) as any[]).map((r) => ({
    userId: r.user_id as string,
    username: r.profiles.username as string,
    flair: r.profiles.equipped_flair as string | null,
    lifetimePoints: r.profiles.lifetime_points as number,
    words: r.words as number,
    points: r.points as number,
    found: r.found as string[],
  }));
}
