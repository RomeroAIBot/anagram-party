'use client';
import { useState } from 'react';
import Link from 'next/link';
import { play, primeAudio } from '@/lib/sound';
import { COSTS } from '@/lib/scoring';
import ConfirmDialog from './ConfirmDialog';

type Props = {
  letters: string[];
  length: number;
  clue: string;
  signedIn: boolean;
  tokens: number;
  initial: { reveals: { position: number; letter: string }[]; guesses: number; solved: boolean };
  answer: string | null;
};

export default function MysteryClient({ letters, length, clue, signedIn, tokens: startTokens, initial, answer }: Props) {
  const [reveals, setReveals] = useState(initial.reveals);
  const [solved, setSolved] = useState<string | null>(initial.solved ? answer : null);
  const [guess, setGuess] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [tokens, setTokens] = useState(startTokens);

  const pattern = Array.from({ length }, (_, i) => reveals.find((r) => r.position === i + 1)?.letter ?? '_');
  const patternSpoken = pattern.map((c, i) => (c === '_' ? `${i + 1} blank` : `${i + 1} ${c}`)).join(', ');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    primeAudio();
    const w = guess.trim().toLowerCase();
    if (w.length !== length) {
      play('wrong');
      setMsg(`It's a ${length}-letter word.`);
      return;
    }
    setBusy(true);
    const data = await fetch('/api/mystery/guess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ word: w }) })
      .then((r) => r.json())
      .catch(() => null);
    setBusy(false);
    setGuess('');
    if (data?.status === 'solved') {
      play('full');
      setSolved(data.word);
      setMsg(`${String(data.word).toUpperCase()} is right! You solved today's Mystery Word${reveals.length ? ` with ${reveals.length} ${reveals.length === 1 ? 'reveal' : 'reveals'}` : ' with no reveals'}.${data.guest ? ' Sign in tomorrow to get on the board.' : ''}`);
    } else if (data?.status === 'wrong') {
      play('wrong');
      setMsg(`${w.toUpperCase()} isn't it. Keep trying; guesses are free.`);
    } else if (data?.status === 'solved_already') {
      setMsg('You already solved today’s word.');
    } else setMsg('That guess did not go through. Try again.');
  }

  async function reveal() {
    setBusy(true);
    const data = await fetch('/api/mystery/reveal', { method: 'POST' }).then((r) => r.json()).catch(() => null);
    setBusy(false);
    setConfirm(false);
    if (data?.status === 'ok') {
      play('milestone');
      setTokens((t) => t - COSTS.mysteryReveal);
      setReveals((r) => [...r, { position: data.position, letter: data.letter }]);
      setMsg(`Letter ${data.position} is ${data.letter}.`);
    } else
      setMsg(
        { insufficient: `You need ${COSTS.mysteryReveal} tokens for a reveal.`, max_reveals: 'Every letter but one is showing already.' }[data?.status as string] ??
          'That reveal did not go through. Your tokens were not spent.',
      );
  }

  return (
    <section className="card" aria-labelledby="mw-h">
      <h2 id="mw-h">Today&apos;s clue</h2>
      <p className="definition">{clue}</p>
      <p>
        Letters: <strong>{letters.join(' ')}</strong>
        <span className="sr-only">. Spelled out: {letters.join(', ')}.</span>
      </p>
      <p>
        <span aria-hidden="true" className="mystery-pattern">
          {pattern.join(' ')}
        </span>
        <span className="sr-only">Known letters by position: {patternSpoken}.</span>
      </p>
      {solved ? (
        <p className="notice notice-ok">
          Solved: <strong>{solved.toUpperCase()}</strong>. Come back after 1:00 AM Eastern for a new one.
        </p>
      ) : (
        <form className="form inline-form" onSubmit={submit}>
          <label>
            Your guess
            <input
              type="text"
              value={guess}
              onChange={(e) => setGuess(e.target.value.replace(/[^a-z]/gi, '').slice(0, length))}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="send"
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy || !guess}>
            Guess
          </button>
        </form>
      )}
      <div role="status" aria-live="polite">
        {msg && <p className="notice">{msg}</p>}
      </div>
      {!solved &&
        (signedIn ? (
          <p>
            <button type="button" className="btn" onClick={() => setConfirm(true)} disabled={busy || reveals.length >= length - 1}>
              Reveal a letter for {COSTS.mysteryReveal} tokens
            </button>{' '}
            <span className="muted">You have {tokens} tokens. Fewer reveals rank higher.</span>
          </p>
        ) : (
          <p className="muted">
            <Link href="/account">Sign in</Link> to reveal letters with tokens and get on the Mystery board.
          </p>
        ))}
      <ConfirmDialog
        open={confirm}
        busy={busy}
        title="Reveal a letter"
        body={`Spend ${COSTS.mysteryReveal} tokens to show one letter in its correct spot? You have ${tokens} tokens.`}
        confirmLabel={`Spend ${COSTS.mysteryReveal} tokens`}
        onConfirm={reveal}
        onCancel={() => setConfirm(false)}
      />
    </section>
  );
}
