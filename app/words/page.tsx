import type { Metadata } from 'next';
import Link from 'next/link';
import WordBookClient from '@/components/WordBookClient';
import { dictionarySize } from '@/lib/defs';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Word Book' };

// Every unique word a player has found in any mode.
export default async function WordBookPage() {
  const user = await currentUser();
  if (!user) {
    return (
      <div className="page">
        <h1>Word Book</h1>
        <p>
          Your Word Book keeps every word you&apos;ve ever found. <Link href="/account">Sign in</Link> to start yours.
        </p>
      </div>
    );
  }
  const db = supabaseAdmin();
  const words: string[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data } = await db.from('word_book').select('word').eq('user_id', user.id).order('word').range(from, from + 999);
    words.push(...(data ?? []).map((r) => r.word));
    if (!data || data.length < 1000) break;
  }
  const size = await dictionarySize();
  return (
    <div className="page">
      <h1>Word Book</h1>
      <p>
        You&apos;ve found {words.length.toLocaleString()} different words, {((words.length / size) * 100).toFixed(2)}% of the {size.toLocaleString()} possible answers.
        {words.length < 1000 ? ` The Wordsmith badge comes at 1,000.` : ''}
      </p>
      <WordBookClient words={words} />
    </div>
  );
}
