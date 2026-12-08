'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { play, primeAudio } from '@/lib/sound';
import { FLAIRS } from '@/lib/catalog';
import CopyLink from './CopyLink';

type Player = { username: string; flair: string | null; words: number; points: number; me: boolean; host: boolean };
type State = { status: 'lobby' | 'playing' | 'done'; endsAt: string | null; players: Player[]; events: { id: number; username: string; len: number; me: boolean }[] };

const ANNOUNCE_KEY = 'ap:partyAnnounce';

// Live scoreboard for a Party Room. Polls every 2 seconds; announces finds by others (word length only).
export default function PartyRoom(props: {
  code: string;
  status: State['status'];
  isHost: boolean;
  joined: boolean;
  seconds: number;
  word: string | null;
  definition: string | null;
  total: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [announceOn, setAnnounceOn] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const lastEvent = useRef(0);
  const first = useRef(true);
  const say = useCallback((t: string) => {
    setMsg('');
    setTimeout(() => setMsg(t), 60);
  }, []);

  useEffect(() => {
    try {
      setAnnounceOn(localStorage.getItem(ANNOUNCE_KEY) !== '0');
    } catch {}
  }, []);

  useEffect(() => {
    if (!props.joined) return;
    let stop = false;
    async function poll() {
      const res = await fetch(`/api/party/state?code=${props.code}&since=${lastEvent.current}`, { cache: 'no-store' }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as State) : null;
      if (stop || !data) return;
      setState(data);
      if (data.events.length) {
        lastEvent.current = data.events[data.events.length - 1].id;
        const others = data.events.filter((e) => !e.me);
        if (!first.current && others.length && announceOn) {
          say(others.map((e) => `${e.username} found a ${e.len}-letter word`).join('. ') + '.');
        }
      }
      first.current = false;
      if (data.status !== props.status) {
        if (data.status === 'playing') play('milestone');
        router.refresh();
      }
    }
    poll();
    const id = setInterval(poll, 2000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [props.code, props.status, props.joined, announceOn, router, say]);

  // Alt+P reads the scoreboard.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyP') {
        e.preventDefault();
        const list = state?.players ?? [];
        say(list.length ? list.map((p, i) => `${i + 1}, ${p.username}${p.me ? ' (you)' : ''}, ${p.words} words`).join('. ') : 'No players yet.');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, say]);

  async function act(url: string) {
    primeAudio();
    setBusy(true);
    const data = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: props.code }) })
      .then((r) => r.json())
      .catch(() => ({}));
    setBusy(false);
    if (data.status === 'ok') router.refresh();
    else say({ full: 'This room is full.', done: 'This room already finished.' }[data.status as string] ?? 'That did not work. Try again.');
  }

  const players = state?.players ?? [];
  const spoken = props.code.split('').join(' ');

  return (
    <section className="card party-room" aria-labelledby="pr-h">
      <h2 id="pr-h">{props.status === 'done' ? 'Final scores' : props.status === 'playing' ? 'Live scoreboard' : 'Waiting room'}</h2>

      {!props.joined && props.status !== 'done' && (
        <p>
          <button type="button" className="btn btn-primary" onClick={() => act('/api/party/join')} disabled={busy}>
            Join this room
          </button>
        </p>
      )}

      {props.status === 'lobby' && props.joined && (
        <>
          <p>
            Room code: <strong aria-hidden="true">{props.code}</strong>
            <span className="sr-only">{spoken}</span>. Share it, or send this link:
          </p>
          <CopyLink path={`/party/${props.code}`} />
          {props.isHost ? (
            <p>
              <button type="button" className="btn btn-primary" onClick={() => act('/api/party/start')} disabled={busy}>
                Start the {Math.round(props.seconds / 60)}-minute game for everyone
              </button>
            </p>
          ) : (
            <p>Waiting for the host to start. The game opens on its own when they do.</p>
          )}
        </>
      )}

      {props.status === 'done' && props.word && (
        <p>
          The word was <strong>{props.word.toUpperCase()}</strong>, with {props.total} answers. {props.definition}
        </p>
      )}

      <table className="board-table">
        <caption className="sr-only">Players in room {spoken}</caption>
        <thead>
          <tr>
            <th scope="col" className="num">Rank</th>
            <th scope="col">Player</th>
            <th scope="col" className="num">Words</th>
            <th scope="col" className="num">Points</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p, i) => (
            <tr key={p.username} className={p.me ? 'me' : undefined}>
              <td className="num">{i + 1}</td>
              <th scope="row">
                {p.username}
                {p.flair && FLAIRS[p.flair] && (
                  <span role="img" aria-label={`, ${FLAIRS[p.flair].label}`}>
                    {' '}
                    {FLAIRS[p.flair].symbol}
                  </span>
                )}
                {p.host && ' (host)'}
                {p.me && <span className="sr-only"> (you)</span>}
              </th>
              <td className="num">{p.words}</td>
              <td className="num">{p.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!players.length && props.joined && <p className="muted">Loading players…</p>}

      <label className="check">
        <input
          type="checkbox"
          checked={announceOn}
          onChange={(e) => {
            setAnnounceOn(e.target.checked);
            try {
              localStorage.setItem(ANNOUNCE_KEY, e.target.checked ? '1' : '0');
            } catch {}
          }}
        />
        Announce when other players find a word
      </label>
      <p className="muted">Alt plus P reads the scoreboard. On a Mac, use Option.</p>
      {props.status === 'done' && (
        <p>
          <Link href="/party">Make or join another room</Link>
        </p>
      )}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {msg}
      </div>
    </section>
  );
}
