import type { Metadata } from 'next';
import Link from 'next/link';
import { COSTS, LEVELS } from '@/lib/scoring';

export const metadata: Metadata = { title: 'How to play' };

export default function HowToPlay() {
  return (
    <div className="page">
      <h1>How to play</h1>
      <p>Every day at 1:00 AM Eastern, everyone gets the same scrambled word. Find as many real words as you can using its letters.</p>

      <div className="card">
        <h2>The rules</h2>
        <ul>
          <li>Answers usually need at least 4 letters. On random days, 3-letter words count too; the puzzle shows a &ldquo;3-letter words count&rdquo; badge when they do.</li>
          <li>Use each letter only as many times as it appears.</li>
          <li>No proper nouns, abbreviations, or hyphenated words.</li>
          <li>Wrong guesses cost nothing, and there&apos;s no guess limit.</li>
          <li>A word that uses every letter is a Full Anagram and earns a bonus.</li>
          <li>The puzzle is open all day, so you can come back as often as you like.</li>
          <li>On Theme Saturdays, the word comes from one category, like music, food, radio, animals or sports.</li>
        </ul>
      </div>

      <div className="card">
        <h2>Points and levels</h2>
        <table className="board-table">
          <caption className="sr-only">Points per word</caption>
          <thead>
            <tr>
              <th scope="col">Word</th>
              <th scope="col" className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row">3 letters (3-letter days, Practice and timed games)</th><td className="num">2</td></tr>
            <tr><th scope="row">4 letters</th><td className="num">5</td></tr>
            <tr><th scope="row">5 letters</th><td className="num">10</td></tr>
            <tr><th scope="row">6 letters</th><td className="num">20</td></tr>
            <tr><th scope="row">7 letters</th><td className="num">35</td></tr>
            <tr><th scope="row">8 letters</th><td className="num">50</td></tr>
            <tr><th scope="row">Each letter past 8</th><td className="num">+20</td></tr>
            <tr><th scope="row">Full Anagram</th><td className="num">+50</td></tr>
            <tr><th scope="row">Every word found</th><td className="num">+200</td></tr>
          </tbody>
        </table>
        <p>
          The daily board ranks by words found; points break ties. Points from every game add up to your level:{' '}
          {LEVELS.map((l) => `${l.name} (${l.at.toLocaleString()})`).join(', ')}. Each new level pays 50 tokens.
        </p>
      </div>

      <div className="card">
        <h2>Hints</h2>
        <p>
          The free Hint button shows 3 answers for 5 seconds (you can pick 1 to 7 under Settings). At least one is a word you haven&apos;t found; the others might be words you already have. There&apos;s no limit, but after a hint closes you wait 5 seconds for the next one.
        </p>
        <p>Signed-in players can also buy sharper hints under &ldquo;More hints for tokens&rdquo;:</p>
        <ul>
          <li>Letter Clue, {COSTS.hints.letter} tokens: the first letter and length of one word you&apos;re missing.</li>
          <li>Starts-With Map, {COSTS.hints.starts} tokens: how many missing words start with each letter.</li>
          <li>Reveal a Word, {COSTS.hints.reveal} tokens: one missing word fills its slot. It never counts toward your rank or points.</li>
        </ul>
        <p>Any hint, free or paid, puts a &ldquo;used hints&rdquo; note next to your name on the daily board.</p>
      </div>

      <div className="card">
        <h2>Party Tokens</h2>
        <p>Signed-in players earn tokens. Tokens never change your spot on the daily board.</p>
        <ul>
          <li>Daily puzzle: 25 for finding 5 words, 15 for finding half, 50 for clearing the board, 10 per Full Anagram.</li>
          <li>Streaks: 100 every 7 days in a row, 500 at 30 days.</li>
          <li>Rarest find: 30 if you found yesterday&apos;s rarest word, paid when the recap posts.</li>
          <li>Party Goal: 25 to everyone who played if the whole party hits the day&apos;s word target.</li>
          <li>Boards: weekly top 3 get 150, 100 and 75; the monthly season top 3 get 500, 300 and 200 and keep a trophy.</li>
          <li>Levels pay 50, and each badge pays 25 once.</li>
        </ul>
        <p>
          Spend them in the <Link href="/shop">Token Shop</Link>: archive puzzles ({COSTS.archive}), Bonus Blitz ({COSTS.bonusBlitz}), Streak Freeze ({COSTS.streakFreeze}, hold up to 2, used automatically on a missed day), Streak Repair ({COSTS.streakRepair}), tile color themes and name flair. Every purchase asks you to confirm first.
        </p>
      </div>

      <div className="card">
        <h2>More games</h2>
        <ul>
          <li><Link href="/practice">Practice</Link>: random puzzles with 3-letter words. 3 new ones free each day, then {COSTS.practiceExtra} tokens each.</li>
          <li><Link href="/blitz">Blitz</Link>: 60 or 90 seconds on a fresh word. One free a day; a Bonus Blitz costs {COSTS.bonusBlitz} and pays 10 to 60 back.</li>
          <li><Link href="/mystery">Mystery Word</Link>: only the full anagram counts. Letter reveals cost {COSTS.mysteryReveal} tokens; fewer reveals rank higher.</li>
          <li><Link href="/duel">Duels</Link>: play 2 minutes, then send a friend the same word. Optional stake of 25, 50 or 100 tokens.</li>
          <li><Link href="/party">Live Party Rooms</Link>: a 5-letter room code and up to 10 players on one word with a live scoreboard.</li>
          <li><Link href="/marathon">Weekly Marathon</Link>: one long word all week, with a community total.</li>
        </ul>
      </div>

      <div className="card">
        <h2>Listen Mode</h2>
        <p>
          Turn on Listen Mode under Settings on any puzzle. The letter tiles are hidden and the letters are spoken instead, so everyone starts on equal footing. Press Play letters or Alt plus L to hear them again, and pick a slow, normal or fast letter speed. Finish your daily words in Listen Mode and an ear shows by your name on the board.
        </p>
      </div>

      <div className="card">
        <h2>Playing with a screen reader or keyboard</h2>
        <p>Type in the answer field and press Enter. The field clears right away so you can keep typing, and every result is announced, along with how many words you&apos;ve found.</p>
        <ul>
          <li><kbd>Escape</kbd> clears your answer.</li>
          <li><kbd>Alt</kbd> + <kbd>S</kbd> shuffles the letters.</li>
          <li><kbd>Alt</kbd> + <kbd>H</kbd> uses a free hint. Screen readers hear the three words once.</li>
          <li><kbd>Alt</kbd> + <kbd>L</kbd> reads the letters, or plays them in Listen Mode.</li>
          <li><kbd>Alt</kbd> + <kbd>R</kbd> reads how many words are left at each length.</li>
          <li><kbd>Alt</kbd> + <kbd>B</kbd> jumps to your found words, grouped by length.</li>
          <li><kbd>Alt</kbd> + <kbd>W</kbd> jumps back to the answer field.</li>
          <li><kbd>Alt</kbd> + <kbd>K</kbd> reads your token balance.</li>
          <li><kbd>Alt</kbd> + <kbd>T</kbd> reads the time left in Blitz, Duels and Party Rooms.</li>
          <li><kbd>Alt</kbd> + <kbd>P</kbd> reads the scoreboard in a Party Room.</li>
          <li><kbd>Alt</kbd> + <kbd>N</kbd> gets a new Practice puzzle.</li>
          <li><kbd>Alt</kbd> + <kbd>M</kbd> mutes or unmutes sound.</li>
        </ul>
        <p>
          On a Mac, use Option instead of Alt. Sounds tell you what happened too: a pop for a correct word, a short buzz for a miss, and a dull thud for a word you already found. Timed games warn you out loud at 30, 10 and 5 seconds.
        </p>
      </div>
      <p>
        <Link href="/">Start today&apos;s party</Link>
      </p>
    </div>
  );
}
