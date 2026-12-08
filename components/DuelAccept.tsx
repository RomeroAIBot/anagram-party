'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ConfirmDialog from './ConfirmDialog';

export default function DuelAccept({ code, stake, tokens }: { code: string; stake: number; tokens: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    const data = await fetch('/api/duel/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      .then((r) => r.json())
      .catch(() => ({}));
    setBusy(false);
    setOpen(false);
    if (data.status === 'ok') return router.refresh();
    setMsg(
      {
        insufficient: `You need ${stake} tokens to match the stake. You have ${tokens}.`,
        expired: 'This duel expired.',
        playing: 'Someone else already accepted this duel.',
        done: 'This duel is already finished.',
        running: 'Finish the game you already have going first.',
      }[data.status as string] ?? 'Could not accept. Try again.',
    );
  }

  return (
    <>
      <button className="btn btn-primary" type="button" onClick={() => setOpen(true)} disabled={busy}>
        Accept and start my 2 minutes
      </button>
      <div role="status" aria-live="polite">
        {msg && <p className="notice notice-err">{msg}</p>}
      </div>
      <ConfirmDialog
        open={open}
        busy={busy}
        title="Accept the duel"
        body={`Your 2-minute clock starts right away${stake ? `, and ${stake} tokens are held as your stake. You have ${tokens}` : ''}.`}
        confirmLabel="Accept and start"
        onConfirm={accept}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
