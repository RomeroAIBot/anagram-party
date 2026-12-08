import { json, rateLimited, clientKey, readJson } from '@/lib/api';
import { getMystery } from '@/lib/modes';
import { getProfile } from '@/lib/data';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { currentPuzzleDate } from '@/lib/time';

// Mystery Word: only the full anagram counts. Guests can play; the board needs an account.
export async function POST(req: Request) {
  const word = String((await readJson(req)).word ?? '').toLowerCase().trim();
  if (!/^[a-z]{2,15}$/.test(word)) return json({ status: 'invalid' }, 400);
  const user = await currentUser();
  if (rateLimited('mystery:' + clientKey(req, user?.id), 30, 60_000)) return json({ status: 'slow_down' }, 429);
  const day = currentPuzzleDate();
  const profile = user ? await getProfile(user.id) : null;
  if (user && profile?.username) {
    const { data, error } = await supabaseAdmin().rpc('mystery_guess', { p_user: user.id, p_day: day, p_word: word });
    if (error) return json({ status: 'error' }, 500);
    return json(data);
  }
  const m = await getMystery(day);
  if (!m) return json({ status: 'no_puzzle' }, 404);
  return json(m.row.full_anagrams.includes(word) ? { status: 'solved', word, guest: true } : { status: 'wrong', word });
}
