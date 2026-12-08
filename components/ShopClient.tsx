'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { COSTS } from '@/lib/scoring';
import ConfirmDialog from './ConfirmDialog';
import { setSoundPack } from '@/lib/sound';

type Item = { id: string; type: string; name: string; description: string; price: number; data: any };

export default function ShopClient({
  items,
  owned,
  profile,
  archiveMin,
  archiveMax,
}: {
  items: Item[];
  owned: string[];
  profile: { tokens: number; streak_freezes: number; equipped_theme: string | null; equipped_flair: string | null; equipped_sound?: string | null };
  archiveMin: string;
  archiveMax: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<null | { label: string; price: number; run: () => Promise<void> }>(null);
  const has = new Set(owned);

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.json().catch(() => ({ status: 'error' }));
  }

  function short(price: number) {
    return profile.tokens < price ? `You need ${price - profile.tokens} more tokens.` : '';
  }

  function buy(item: Item) {
    setPending({
      label: item.name,
      price: item.price,
      run: async () => {
        const data = await post('/api/shop/buy', { item: item.id });
        const text: Record<string, string> = {
          ok: `You bought ${item.name}.`,
          insufficient: `You need ${item.price} tokens for ${item.name}.`,
          owned: `You already own ${item.name}.`,
          max_freezes: 'You already hold 2 Streak Freezes, the most you can have.',
        };
        setMsg({ ok: data.status === 'ok', text: text[data.status] ?? 'That purchase did not go through. Your tokens were not spent.' });
        if (data.status === 'ok') router.refresh();
      },
    });
  }

  function archive(date: string) {
    setPending({
      label: `the archive puzzle from ${date}`,
      price: COSTS.archive,
      run: async () => {
        const data = await post('/api/unlock', { type: 'archive', date });
        if (data.status === 'ok' || data.status === 'already') return router.push(`/play/${data.puzzle_id}`);
        const text: Record<string, string> = {
          insufficient: `You need ${COSTS.archive} tokens for an archive puzzle.`,
          no_puzzle: 'There was no puzzle on that date.',
          invalid: 'Pick a date before today.',
        };
        setMsg({ ok: false, text: text[data.status] ?? 'Something went wrong. Your tokens were not spent.' });
      },
    });
  }

  async function equip(type: 'theme' | 'flair' | 'sound', item: string | null) {
    setBusy(true);
    const data = await post('/api/shop/equip', { type, item });
    setBusy(false);
    setMsg({ ok: data.status === 'ok', text: data.status === 'ok' ? (item ? 'Equipped.' : 'Taken off.') : 'Could not change that. Try again.' });
    if (data.status === 'ok' && type === 'sound') setSoundPack(item);
    if (data.status === 'ok') router.refresh();
  }

  const freeze = items.find((i) => i.id === 'streak_freeze');
  const themes = items.filter((i) => i.type === 'theme');
  const flairs = items.filter((i) => i.type === 'flair');
  const sounds = items.filter((i) => i.type === 'sound_pack');

  return (
    <>
      <h1>Token Shop</h1>
      <p>
        You have <strong>{profile.tokens}</strong> Party Tokens. Nothing here changes your spot on the daily leaderboard.
      </p>
      <div role="status" aria-live="polite">
        {msg && <p className={`notice ${msg.ok ? 'notice-ok' : 'notice-err'}`}>{msg.text}</p>}
      </div>

      <section className="card" aria-labelledby="play-h">
        <h2 id="play-h">More to play</h2>
        <div className="shop">
          <form
            className="item"
            onSubmit={(e) => {
              e.preventDefault();
              archive(String(new FormData(e.currentTarget).get('date')));
            }}
          >
            <h3>Archive Puzzle</h3>
            <p>Replay any past daily puzzle. Unranked.</p>
            <p className="price">{COSTS.archive} tokens</p>
            <label className="form">
              Puzzle date
              <input type="date" name="date" min={archiveMin} max={archiveMax} required />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy || archiveMax < archiveMin} aria-describedby="arch-need">
              Unlock that day for {COSTS.archive} tokens
            </button>
            <p id="arch-need" className="muted">{short(COSTS.archive)}</p>
          </form>
          <div className="item">
            <h3>Bonus Blitz</h3>
            <p>A fresh word on a 60 or 90 second clock. Pays 10 to 60 tokens back depending on how many words you find.</p>
            <p className="price">{COSTS.bonusBlitz} tokens</p>
            <Link className="btn btn-primary" href="/blitz">
              Go to Blitz
            </Link>
          </div>
          <div className="item">
            <h3>Extra practice puzzles</h3>
            <p>Practice gives you 3 new puzzles free each day. More cost {COSTS.practiceExtra} tokens each, right from the Practice page.</p>
            <Link className="btn" href="/practice">
              Go to Practice
            </Link>
          </div>
        </div>
      </section>

      {freeze && (
        <section className="card" aria-labelledby="streak-h">
          <h2 id="streak-h">Streak protection</h2>
          <div className="shop">
            <div className="item">
              <h3>{freeze.name}</h3>
              <p>{freeze.description}</p>
              <p>You hold {profile.streak_freezes} of 2.</p>
              <p className="price">{freeze.price} tokens</p>
              <button className="btn btn-primary" type="button" disabled={busy || profile.streak_freezes >= 2} onClick={() => buy(freeze)} aria-describedby="fz-need">
                Buy Streak Freeze for {freeze.price} tokens
              </button>
              <p id="fz-need" className="muted">
                {profile.streak_freezes >= 2 ? 'You already hold the most you can.' : short(freeze.price)}
              </p>
            </div>
            <div className="item">
              <h3>Streak Repair</h3>
              <p>Brings back a streak that broke in the last day, if you had no freeze. When it&apos;s available, a repair button shows on your account page.</p>
              <p className="price">{COSTS.streakRepair} tokens</p>
              <Link className="btn" href="/account">
                Check your account
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="theme-h">
        <h2 id="theme-h">Tile color themes</h2>
        <p className="muted">Changes the color of your letter tiles. Only you see it.</p>
        <div className="shop">
          {themes.map((t) => {
            const mine = has.has(t.id);
            const on = profile.equipped_theme === t.id;
            return (
              <div className="item" key={t.id}>
                <h3>{t.name}</h3>
                <p>{t.description}</p>
                <div className={`theme-preview`} data-tiles={t.data?.key} aria-hidden="true">
                  {['P', 'A', 'R', 'T'].map((l, i) => (
                    <span key={i} className={`tile tile-${i}`}>
                      {l}
                    </span>
                  ))}
                </div>
                {mine ? (
                  on ? (
                    <button className="btn" type="button" disabled={busy} onClick={() => equip('theme', null)}>
                      Take off {t.name} (in use)
                    </button>
                  ) : (
                    <button className="btn btn-primary" type="button" disabled={busy} onClick={() => equip('theme', t.id)}>
                      Use {t.name}
                    </button>
                  )
                ) : (
                  <>
                    <p className="price">{t.price} tokens</p>
                    <button className="btn btn-primary" type="button" disabled={busy} onClick={() => buy(t)} aria-describedby={`need-${t.id}`}>
                      Buy {t.name} for {t.price} tokens
                    </button>
                    <p id={`need-${t.id}`} className="muted">{short(t.price)}</p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="card" aria-labelledby="flair-h">
        <h2 id="flair-h">Name flair</h2>
        <p className="muted">A small symbol beside your name on every board. Screen readers say its name.</p>
        <div className="shop">
          {flairs.map((f) => {
            const mine = has.has(f.id);
            const on = profile.equipped_flair === f.id;
            return (
              <div className="item" key={f.id}>
                <h3>
                  <span aria-hidden="true">{f.data?.symbol}</span> {f.name}
                </h3>
                <p>{f.description}</p>
                {mine ? (
                  on ? (
                    <button className="btn" type="button" disabled={busy} onClick={() => equip('flair', null)}>
                      Take off {f.name} (in use)
                    </button>
                  ) : (
                    <button className="btn btn-primary" type="button" disabled={busy} onClick={() => equip('flair', f.id)}>
                      Use {f.name}
                    </button>
                  )
                ) : (
                  <>
                    <p className="price">{f.price} tokens</p>
                    <button className="btn btn-primary" type="button" disabled={busy} onClick={() => buy(f)} aria-describedby={`need-${f.id}`}>
                      Buy {f.name} for {f.price} tokens
                    </button>
                    <p id={`need-${f.id}`} className="muted">{short(f.price)}</p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {sounds.length > 0 && (
        <section className="card" aria-labelledby="sound-h">
          <h2 id="sound-h">Sound packs</h2>
          <p className="muted">Changes every sound in the game. Switch packs any time on your account page.</p>
          <div className="shop">
            {sounds.map((p) => {
              const mine = has.has(p.id);
              const on = profile.equipped_sound === p.id;
              return (
                <div className="item" key={p.id}>
                  <h3>{p.name}</h3>
                  <p>{p.description}</p>
                  {mine ? (
                    on ? (
                      <button className="btn" type="button" disabled={busy} onClick={() => equip('sound', null)}>
                        Go back to Balloon Party ({p.name} in use)
                      </button>
                    ) : (
                      <button className="btn btn-primary" type="button" disabled={busy} onClick={() => equip('sound', p.id)}>
                        Use {p.name}
                      </button>
                    )
                  ) : (
                    <>
                      <p className="price">{p.price} tokens</p>
                      <button className="btn btn-primary" type="button" disabled={busy} onClick={() => buy(p)} aria-describedby={`need-${p.id}`}>
                        Buy {p.name} for {p.price} tokens
                      </button>
                      <p id={`need-${p.id}`} className="muted">{short(p.price)}</p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={!!pending}
        busy={busy}
        title="Confirm purchase"
        body={pending ? `Spend ${pending.price} tokens on ${pending.label}? You have ${profile.tokens} tokens.` : ''}
        confirmLabel={pending ? `Spend ${pending.price} tokens` : 'Buy'}
        onConfirm={async () => {
          if (!pending) return;
          setBusy(true);
          await pending.run();
          setBusy(false);
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />
    </>
  );
}
