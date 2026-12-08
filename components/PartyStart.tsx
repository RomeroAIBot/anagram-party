'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function PartyStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(3);

  async function host() {
    setBusy(true);
    const data = await fetch('/api/party/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seconds: minutes * 60 }) })
      .then((r) => r.json())
      .catch(() => ({}));
    setBusy(false);
    if (data.status === 'ok') return router.push(`/party/${data.code}`);
    setMsg('Could not make a room. Try again.');
  }

  async function join(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') || '').toUpperCase().replace(/[^A-Z]/g, '');
    setBusy(true);
    const data = await fetch('/api/party/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      .then((r) => r.json())
      .catch(() => ({}));
    setBusy(false);
    if (data.status === 'ok') return router.push(`/party/${data.code}`);
    setMsg(
      { no_room: `No room with the code ${code.split('').join(' ')}.`, full: 'That room is full.', done: 'That room already finished.', invalid: 'Room codes are 5 letters.' }[
        data.status as string
      ] ?? 'Could not join. Try again.',
    );
  }

  return (
    <>
      <section className="card" aria-labelledby="host-h">
        <h2 id="host-h">Host a room</h2>
        <fieldset className="form">
          <legend>Game length</legend>
          {[2, 3, 5].map((m) => (
            <label key={m} className="check">
              <input type="radio" name="mins" checked={minutes === m} onChange={() => setMinutes(m)} /> {m} minutes
            </label>
          ))}
        </fieldset>
        <button className="btn btn-primary" type="button" onClick={host} disabled={busy}>
          Make a room
        </button>
      </section>
      <section className="card" aria-labelledby="join-h">
        <h2 id="join-h">Join a room</h2>
        <form className="form inline-form" onSubmit={join}>
          <label>
            Room code
            <input name="code" required maxLength={7} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Join
          </button>
        </form>
      </section>
      <div role="status" aria-live="polite">
        {msg && <p className="notice notice-err">{msg}</p>}
      </div>
    </>
  );
}
