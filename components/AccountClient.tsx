'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { COSTS, levelFor, LEVELS } from '@/lib/scoring';
import type { Profile } from '@/lib/data';
import ConfirmDialog from './ConfirmDialog';
import SoundPackSettings from './SoundPackSettings';

type Props = {
  email: string | null;
  profile: Profile | null;
  unlocked: { id: number; label: string }[];
  history: { amount: number; reason: string; created_at: string }[];
  archiveMin: string;
  archiveMax: string;
  badges: { id: string; name: string; description: string; earned: boolean }[];
  friends: string[];
  trophies: { kind: string; period: string; place: number | null; amount: number }[];
  duels: { wins: number; losses: number; ties: number };
  wordCount: number;
  dictSize: number;
  canRepair: boolean;
  soundPacks: { id: string; name: string; description: string }[];
};

const REASONS: Record<string, string> = {
  daily_play: 'Played the daily puzzle',
  half_found: 'Found half the words',
  cleared: 'Cleared the board',
  full_anagram: 'Full Anagram',
  streak_7: '7-day streak',
  streak_30: '30-day streak',
  unlock: 'Unlocked an archive puzzle',
  hint_paid: 'Paid hint',
  shop_purchase: 'Shop purchase',
  streak_freeze: 'Bought a Streak Freeze',
  streak_freeze_used: 'Streak Freeze used',
  streak_repair: 'Streak Repair',
  practice_extra: 'Extra practice puzzle',
  bonus_blitz: 'Bonus Blitz',
  blitz_payout: 'Bonus Blitz payout',
  duel_stake: 'Duel stake',
  duel_win: 'Won a Duel',
  duel_refund: 'Duel stake returned',
  mystery_reveal: 'Mystery Word letter',
  rarest_find: "Found the day's rarest word",
  party_goal: 'Party Goal reached',
  weekly_top: 'Weekly top 3',
  season_top: 'Monthly season top 3',
  marathon_top: 'Weekly Marathon top 3',
  level_up: 'Level up',
  badge: 'Badge earned',
};

const TROPHY_KIND: Record<string, string> = { season: 'Monthly season', weekly: 'Weekly board', marathon: 'Weekly Marathon' };
const PLACE = ['', '1st', '2nd', '3rd'];

export default function AccountClient({ email, profile, unlocked, history, archiveMin, archiveMax, badges, friends, trophies, duels, wordCount, dictSize, canRepair, soundPacks }: Props) {
  const router = useRouter();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pwStatus, setPwStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<'signin' | 'signup' | 'link'>('signup');

  async function sendLink(addr: string) {
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email: addr,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/account` },
    });
    if (error) {
      setError(/rate|limit|many/i.test(error.message) ? 'Too many sign-in emails were sent recently. Try again in an hour, or use a password instead.' : 'We could not send the link. Check the address and try again.');
    } else setSentTo(addr);
  }

  async function submitAuth(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(null);
    const f = new FormData(e.currentTarget);
    const addr = String(f.get('email') || '').trim();
    const password = String(f.get('password') || '');
    if (!addr) return setError('Enter your email address.');
    setBusy(true);
    const sb = supabaseBrowser();
    try {
      if (mode === 'link') {
        await sendLink(addr);
      } else if (mode === 'signup') {
        if (password.length < 8) return setError('Use a password with at least 8 characters.');
        const { data, error } = await sb.auth.signUp({
          email: addr,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/account` },
        });
        if (error) {
          setError(/registered|exists/i.test(error.message) ? 'That email already has an account. Choose Sign in instead.' : error.message);
        } else if (data.user && data.user.identities?.length === 0) {
          // Supabase answers a repeat sign-up with a fake success and sends no email.
          setError("That email already has an account. Choose Sign in with my password, or Email me a sign-in link if you don't know the password. Once you're in, you can set a new password on this page.");
        } else if (data.session) {
          router.refresh();
        } else {
          setSentTo(addr);
        }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: addr, password });
        if (error) setError('That email and password don\'t match. Try again, or get a sign-in link by email.');
        else router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(null);
    setPwStatus(null);
    const form = e.currentTarget;
    const password = String(new FormData(form).get('newpassword') || '');
    if (password.length < 8) return setPwStatus({ ok: false, text: 'Use a password with at least 8 characters.' });
    setBusy(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      const same = /different|same/i.test(error.message);
      return setPwStatus({ ok: false, text: same ? 'That is already your password. Choose a different one.' : 'Could not update your password. Try again.' });
    }
    form.reset();
    setPwStatus({ ok: true, text: 'Your password has been updated. Use it next time you sign in.' });
  }

  async function saveName(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(null);
    const username = String(new FormData(e.currentTarget).get('username') || '').trim();
    setBusy(true);
    const res = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error);
    setOk(`You're ${data.username}. Saved.`);
    router.refresh();
  }

  const [friendMsg, setFriendMsg] = useState<string | null>(null);
  const [repairOpen, setRepairOpen] = useState(false);
  const level = levelFor(profile?.lifetime_points ?? 0);

  async function follow(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const username = String(new FormData(form).get('friend') || '').trim();
    setBusy(true);
    const res = await fetch('/api/follow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    const msg: Record<string, string> = {
      followed: `You're following ${data.username}.`,
      not_found: `No player named ${username}.`,
      self: "That's you!",
      too_many: 'You can follow up to 200 players.',
    };
    setFriendMsg(msg[data.status] ?? 'Something went wrong. Try again.');
    if (data.status === 'followed') {
      form.reset();
      router.refresh();
    }
  }

  async function unfollow(username: string) {
    setBusy(true);
    await fetch('/api/follow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, unfollow: true }) });
    setBusy(false);
    setFriendMsg(`You unfollowed ${username}.`);
    router.refresh();
  }

  async function repair() {
    setError(null);
    setOk(null);
    setBusy(true);
    const res = await fetch('/api/streak/repair', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setRepairOpen(false);
    if (data.status === 'ok') {
      setOk(`Streak repaired. You're back at ${data.streak} days.`);
      router.refresh();
    } else setError(data.status === 'insufficient' ? `You need ${COSTS.streakRepair} tokens.` : 'There is no streak to repair right now.');
  }

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.refresh();
  }

  const status = (
    <>
      {error && (
        <p className="notice notice-err" role="alert">
          {error}
        </p>
      )}
      {ok && (
        <p className="notice notice-ok" role="status">
          {ok}
        </p>
      )}
    </>
  );

  if (!email) {
    const labels = { signup: 'Create account', signin: 'Sign in', link: 'Email me a link' } as const;
    return (
      <>
        <h1>{mode === 'signup' ? 'Create your account' : 'Sign in'}</h1>
        <p>An account saves your words, keeps your streak, earns Party Tokens, and puts you on the leaderboard.</p>
        {status}
        {sentTo ? (
          <p className="notice notice-ok" role="status">
            Check {sentTo} for an email from us. Open the link in it to finish signing in.
          </p>
        ) : (
          <form className="form card" onSubmit={submitAuth}>
            <fieldset className="mode-switch">
              <legend>What do you want to do?</legend>
              {(['signup', 'signin', 'link'] as const).map((m) => (
                <label key={m} className="radio">
                  <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => { setMode(m); setError(null); }} />
                  {m === 'signup' ? 'Create a new account' : m === 'signin' ? 'Sign in with my password' : 'Email me a sign-in link (no password)'}
                </label>
              ))}
            </fieldset>
            <label>
              Email address
              <input type="email" name="email" autoComplete="email" required />
            </label>
            {mode !== 'link' && (
              <label>
                Password
                <input
                  type="password"
                  name="password"
                  required
                  minLength={mode === 'signup' ? 8 : undefined}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  aria-describedby={mode === 'signup' ? 'pw-help' : undefined}
                />
              </label>
            )}
            {mode === 'signup' && (
              <p id="pw-help" className="muted">
                At least 8 characters.
              </p>
            )}
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'One moment…' : labels[mode]}
            </button>
            {mode === 'signin' && (
              <button type="button" className="linkish" onClick={() => setMode('link')}>
                Forgot your password? Get a sign-in link by email.
              </button>
            )}
          </form>
        )}
        <p className="muted">You must be 13 or older to make an account.</p>
      </>
    );
  }

  if (!profile?.username) {
    return (
      <>
        <h1>Pick your player name</h1>
        <p>This is the name everyone sees on the leaderboard.</p>
        {status}
        <form className="form card" onSubmit={saveName}>
          <label>
            Player name
            <input type="text" name="username" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]{3,20}" aria-describedby="name-help" autoComplete="nickname" />
          </label>
          <p id="name-help" className="muted">3 to 20 letters, numbers, or underscores.</p>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Save name
          </button>
        </form>
        <button className="btn" type="button" onClick={signOut}>
          Sign out
        </button>
      </>
    );
  }

  return (
    <>
      <h1>{profile.username}</h1>
      {status}
      <dl className="stats">
        <div>
          <dt>Party Tokens</dt>
          <dd>{profile.tokens}</dd>
        </div>
        <div>
          <dt>Streak</dt>
          <dd>{profile.current_streak}</dd>
        </div>
        <div>
          <dt>Best streak</dt>
          <dd>{profile.best_streak}</dd>
        </div>
      </dl>

      <section className="card" aria-labelledby="lvl-h">
        <h2 id="lvl-h">Level: {level.name}</h2>
        <p>
          {profile.lifetime_points.toLocaleString()} lifetime points.{' '}
          {level.next ? `${level.toNext.toLocaleString()} more to reach ${level.next}.` : 'You reached the top level.'}
        </p>
        <details>
          <summary>All levels</summary>
          <table className="board-table">
            <caption className="sr-only">Levels and rewards</caption>
            <thead>
              <tr>
                <th scope="col">Level</th>
                <th scope="col" className="num">Lifetime points</th>
                <th scope="col">Reward</th>
              </tr>
            </thead>
            <tbody>
              {LEVELS.map((l) => (
                <tr key={l.name}>
                  <th scope="row">{l.name}</th>
                  <td className="num">{l.at.toLocaleString()}</td>
                  <td>{l.reward}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <section className="card" aria-labelledby="streak-h">
        <h2 id="streak-h">Streak protection</h2>
        <p>
          Streak Freezes held: {profile.streak_freezes} of 2. A freeze is used automatically when you miss a day.
        </p>
        {canRepair && (
          <>
            <p>Your streak broke in the last day. A Streak Repair brings it back for {COSTS.streakRepair} tokens.</p>
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => setRepairOpen(true)} aria-disabled={profile.tokens < COSTS.streakRepair || undefined}>
              Repair my streak for {COSTS.streakRepair} tokens
            </button>
          </>
        )}
        <p>
          <Link href="/shop">Visit the Token Shop</Link> for Streak Freezes, archive puzzles, tile themes and name flair.
        </p>
      </section>

      <section className="card" aria-labelledby="badge-h">
        <h2 id="badge-h">
          Badges: {badges.filter((b) => b.earned).length} of {badges.length}
        </h2>
        <ul className="badge-list">
          {badges.map((b) => (
            <li key={b.id} className={b.earned ? 'earned' : 'locked'}>
              <strong>{b.name}</strong>, {b.earned ? 'earned' : 'not yet'}. {b.description}
            </li>
          ))}
        </ul>
      </section>

      {trophies.length > 0 && (
        <section className="card" aria-labelledby="troph-h">
          <h2 id="troph-h">Trophies</h2>
          <ul>
            {trophies.map((t) => (
              <li key={`${t.kind}-${t.period}`}>
                {PLACE[t.place ?? 0] ?? ''} place, {TROPHY_KIND[t.kind] ?? t.kind}, {t.period} (+{t.amount} tokens)
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="more-h">
        <h2 id="more-h">Your records</h2>
        <ul>
          <li>
            <Link href="/words">Word Book</Link>: {wordCount.toLocaleString()} words, {((wordCount / dictSize) * 100).toFixed(2)}% of every possible answer.
          </li>
          <li>
            Duels: {duels.wins} won, {duels.losses} lost, {duels.ties} tied. <Link href="/duel">Start a Duel</Link>
          </li>
        </ul>
      </section>

      <section className="card" aria-labelledby="fr-h">
        <h2 id="fr-h">Friends</h2>
        <p className="muted">Follow players by name to see them on the Friends board.</p>
        <form className="form inline-form" onSubmit={follow}>
          <label>
            Player name to follow
            <input type="text" name="friend" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]{3,20}" autoComplete="off" />
          </label>
          <button className="btn" type="submit" disabled={busy}>
            Follow
          </button>
        </form>
        <div role="status" aria-live="polite">
          {friendMsg && <p className="notice">{friendMsg}</p>}
        </div>
        {friends.length > 0 ? (
          <ul className="friend-list">
            {friends.map((f) => (
              <li key={f}>
                {f}{' '}
                <button type="button" className="btn btn-small" onClick={() => unfollow(f)} disabled={busy}>
                  Unfollow {f}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>You aren&apos;t following anyone yet.</p>
        )}
        <p>
          <Link href="/leaderboard?view=friends">See the Friends board</Link>
        </p>
      </section>

      {unlocked.length > 0 && (
        <section className="card" aria-labelledby="unl-h">
          <h2 id="unl-h">Your unlocked puzzles</h2>
          <ul>
            {unlocked.map((u) => (
              <li key={u.id}>
                <Link href={`/play/${u.id}`}>{u.label}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {history.length > 0 && (
        <section className="card" aria-labelledby="hist-h">
          <h2 id="hist-h">Recent tokens</h2>
          <table className="board-table">
            <caption className="sr-only">Your recent token activity</caption>
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col" className="num">Tokens</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h, i) => (
                <tr key={i}>
                  <th scope="row">{REASONS[h.reason] ?? h.reason}</th>
                  <td className="num">{h.amount > 0 ? `+${h.amount}` : h.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {soundPacks.length > 0 && <SoundPackSettings packs={soundPacks} equipped={profile?.equipped_sound ?? null} />}

      <section className="card" aria-labelledby="pw-h">
        <h2 id="pw-h">Password</h2>
        <form className="form" onSubmit={changePassword}>
          <label>
            New password
            <input type="password" name="newpassword" minLength={8} required autoComplete="new-password" />
          </label>
          <button className="btn" type="submit" disabled={busy}>
            Save password
          </button>
        </form>
        <div role="status" aria-live="polite">
          {pwStatus && <p className={`notice ${pwStatus.ok ? 'notice-ok' : 'notice-err'}`}>{pwStatus.text}</p>}
        </div>
      </section>

      <ConfirmDialog
        open={repairOpen}
        busy={busy}
        title="Streak Repair"
        body={`Spend ${COSTS.streakRepair} tokens to bring your streak back? You have ${profile.tokens} tokens.`}
        confirmLabel={`Spend ${COSTS.streakRepair} tokens`}
        onConfirm={repair}
        onCancel={() => setRepairOpen(false)}
      />

      <p className="muted">Signed in as {email}.</p>
      <button className="btn" type="button" onClick={signOut}>
        Sign out
      </button>
    </>
  );
}
