'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COSTS } from '@/lib/scoring';
import ConfirmDialog from './ConfirmDialog';

export default function BlitzStart({ freeUsed, tokens }: { freeUsed: boolean; tokens: number }) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(90);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function start(bonus: boolean) {
    setBusy(true);
    const res = await fetch('/api/blitz/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bonus, seconds }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setConfirm(false);
    if (data.status === 'ok' || data.status === 'running') return router.refresh();
    const text: Record<string, string> = {
      used: "You've played today's free Blitz. Try a Bonus Blitz, or come back after the 1:00 AM reset.",
      insufficient: `You need ${COSTS.bonusBlitz} tokens for a Bonus Blitz.`,
    };
    setMsg(text[data.status] ?? 'Could not start a Blitz. Try again.');
  }

  return (
    <section className="card" aria-labelledby="start-h">
      <h2 id="start-h">Start a Blitz</h2>
      <fieldset className="form">
        <legend>Clock</legend>
        {[60, 90].map((s) => (
          <label key={s} className="check">
            <input type="radio" name="secs" value={s} checked={seconds === s} onChange={() => setSeconds(s)} /> {s} seconds
          </label>
        ))}
      </fieldset>
      <div className="entry-actions">
        <button className="btn btn-primary" type="button" disabled={busy || freeUsed} onClick={() => start(false)} aria-describedby="free-note">
          Play today&apos;s free Blitz
        </button>
        <button className="btn" type="button" disabled={busy} onClick={() => setConfirm(true)} aria-describedby="bonus-note">
          Bonus Blitz for {COSTS.bonusBlitz} tokens
        </button>
      </div>
      <p id="free-note" className="muted">{freeUsed ? "Today's free Blitz is used. A new one comes at the 1:00 AM reset." : 'One free Blitz a day. No tokens either way.'}</p>
      <p id="bonus-note" className="muted">
        Bonus Blitz pays back 10 tokens for 0 to 4 words, 20 for 5 or more, 30 for 10, 45 for 15, and 60 for 20 or more. You can come out at most 50 tokens ahead per day. You have {tokens} tokens.
      </p>
      <div role="status" aria-live="polite">
        {msg && <p className="notice notice-err">{msg}</p>}
      </div>
      <ConfirmDialog
        open={confirm}
        busy={busy}
        title="Bonus Blitz"
        body={`Spend ${COSTS.bonusBlitz} tokens on a ${seconds}-second Bonus Blitz? The clock starts right away. You have ${tokens} tokens.`}
        confirmLabel={`Spend ${COSTS.bonusBlitz} tokens and start`}
        onConfirm={() => start(true)}
        onCancel={() => setConfirm(false)}
      />
    </section>
  );
}
