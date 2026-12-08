'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { DUEL_STAKES } from '@/lib/scoring';
import ConfirmDialog from './ConfirmDialog';

export default function DuelCreate({ tokens }: { tokens: number }) {
  const router = useRouter();
  const [stake, setStake] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    const data = await fetch('/api/duel/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stake }) })
      .then((r) => r.json())
      .catch(() => ({}));
    setBusy(false);
    setConfirm(false);
    if (data.status === 'ok') return router.push(`/duel/${data.code}`);
    setMsg(
      { insufficient: `You need ${stake} tokens for that stake.`, running: 'Finish the game you already have going first.' }[data.status as string] ?? 'Could not start a duel. Try again.',
    );
  }

  return (
    <section className="card" aria-labelledby="new-h">
      <h2 id="new-h">Start a duel</h2>
      <fieldset className="form">
        <legend>Stake</legend>
        {DUEL_STAKES.map((s) => (
          <label key={s} className="check">
            <input type="radio" name="stake" value={s} checked={stake === s} onChange={() => setStake(s)} disabled={s > tokens} />{' '}
            {s ? `${s} tokens` : 'No stake'}
            {s > tokens ? ` (you have ${tokens})` : ''}
          </label>
        ))}
      </fieldset>
      <button className="btn btn-primary" type="button" disabled={busy} onClick={() => setConfirm(true)}>
        Start my 2 minutes
      </button>
      <div role="status" aria-live="polite">
        {msg && <p className="notice notice-err">{msg}</p>}
      </div>
      <ConfirmDialog
        open={confirm}
        busy={busy}
        title="Start a duel"
        body={`Your 2-minute clock starts right away${stake ? `, and ${stake} tokens are held as your stake until the duel ends` : ''}.`}
        confirmLabel="Start"
        onConfirm={create}
        onCancel={() => setConfirm(false)}
      />
    </section>
  );
}
