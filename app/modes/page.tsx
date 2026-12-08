import type { Metadata } from 'next';
import Link from 'next/link';
import { COSTS } from '@/lib/scoring';

export const metadata: Metadata = { title: 'More Games' };

const MODES = [
  { href: '/blitz', name: 'Blitz', what: `60 or 90 seconds on a fresh word. One free Blitz a day; a Bonus Blitz costs ${COSTS.bonusBlitz} tokens and pays 10 to 60 back. Weekly Blitz board.`, account: true },
  { href: '/mystery', name: 'Mystery Word', what: `A new word every day where only the full anagram counts. Start from the definition. Letter reveals cost ${COSTS.mysteryReveal} tokens.`, account: false },
  { href: '/duel', name: 'Duels', what: 'Play a 2-minute word, then send a friend the link to play the same one. Optional token stake; the winner takes both.', account: true },
  { href: '/party', name: 'Live Party Rooms', what: 'Make a room code, bring up to 9 friends, and race on the same word with a live scoreboard.', account: true },
  { href: '/marathon', name: 'Weekly Marathon', what: 'One long word open Monday through Sunday, with a community count of every word found. Top 3 get tokens.', account: true },
  { href: '/practice', name: 'Practice', what: `Random puzzles just for fun, with 3-letter words. 3 free a day, then ${COSTS.practiceExtra} tokens each.`, account: true },
];

export default function ModesPage() {
  return (
    <div className="page">
      <h1>More Games</h1>
      <p>The daily puzzle is the main event. These are for when you want more.</p>
      <ul className="mode-list">
        {MODES.map((m) => (
          <li key={m.href} className="card">
            <h2>
              <Link href={m.href}>{m.name}</Link>
            </h2>
            <p>{m.what}</p>
            <p className="muted">{m.account ? 'Needs a free account.' : 'Anyone can play; the board needs an account.'}</p>
          </li>
        ))}
      </ul>
      <p>
        Listen Mode works on every puzzle: open Settings under the puzzle and turn it on to hide the letters and hear them instead.
      </p>
    </div>
  );
}
