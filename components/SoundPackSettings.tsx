'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { play, primeAudio, setSoundPack } from '@/lib/sound';

type Pack = { id: string; name: string; description: string };

// Account setting: which sound pack plays everywhere in the game. Only shows for players who own a pack.
export default function SoundPackSettings({ packs, equipped }: { packs: Pack[]; equipped: string | null }) {
  const router = useRouter();
  const [current, setCurrent] = useState<string>(equipped ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const options: Pack[] = [{ id: '', name: 'Balloon Party', description: 'Balloon pops and party horns. The free pack everyone starts with.' }, ...packs];

  function sample() {
    primeAudio();
    play('correct', 4);
    setTimeout(() => play('correct', 7), 900);
    setTimeout(() => play('full'), 2100);
  }

  async function choose(id: string) {
    if (busy || id === current) return;
    const before = current;
    setCurrent(id);
    setBusy(true);
    primeAudio();
    const data = await fetch('/api/shop/equip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'sound', item: id || null }),
    })
      .then((r) => r.json())
      .catch(() => null);
    setBusy(false);
    const name = options.find((o) => o.id === id)?.name ?? 'Balloon Party';
    if (data?.status !== 'ok') {
      setCurrent(before);
      setMsg({ ok: false, text: 'Could not change your sound pack. Try again.' });
      return;
    }
    await setSoundPack(id || null);
    setMsg({ ok: true, text: `${name} is now your sound pack for the whole game.` });
    play('correct', 5);
    router.refresh();
  }

  return (
    <section className="card" aria-labelledby="sound-h">
      <h2 id="sound-h">Sound pack</h2>
      <p className="muted">Changes every sound in the game, on every device you sign in on. Mute and volume are in Settings on the play page.</p>
      <fieldset className="radio-list" disabled={busy}>
        <legend>Pick a sound pack</legend>
        {options.map((o) => (
          <label key={o.id || 'default'}>
            <input type="radio" name="sound-pack" value={o.id} checked={current === o.id} onChange={() => choose(o.id)} />
            <span>
              <strong>{o.name}</strong>
              {current === o.id ? ' (in use)' : ''}. {o.description}
            </span>
          </label>
        ))}
      </fieldset>
      <button type="button" className="btn" onClick={sample}>
        Hear a sample
      </button>
      <div role="status" aria-live="polite">
        {msg && <p className={`notice ${msg.ok ? 'notice-ok' : 'notice-err'}`}>{msg.text}</p>}
      </div>
    </section>
  );
}
