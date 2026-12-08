'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { PublicPuzzle } from '@/lib/data';
import { loadSoundSettings, play, primeAudio, saveSoundSettings, setSoundPack, stopLong } from '@/lib/sound';
import { COSTS, FREE_PRACTICE, levelFor, wordPoints } from '@/lib/scoring';
import { Confetti, type ConfettiHandle } from './Confetti';
import { Countdown } from './Countdown';
import ConfirmDialog from './ConfirmDialog';

type Me = {
  signedIn: boolean;
  profile?: {
    username: string | null;
    tokens: number;
    current_streak: number;
    lifetime_points?: number;
    equipped_theme?: string | null;
    equipped_sound?: string | null;
  } | null;
  play?: { found: string[]; points: number; cleared: boolean; hints_used?: number; revealed?: string[] } | null;
};

type Feedback = { kind: 'correct' | 'full' | 'wrong' | 'repeat' | 'info'; text: string } | null;

/** How a puzzle is played. Leave out for the daily puzzle (and archive days). */
export type GameMode = {
  key: 'practice' | 'blitz' | 'duel' | 'party' | 'marathon';
  title: string;
  eyebrow: string;
  guessUrl: string;
  extra?: Record<string, unknown>;
  hintUrl?: string | null;
  initialFound: string[];
  /** Timed modes: when the clock runs out (ISO) and the server's clock when the page was made. */
  endsAt?: string | null;
  serverNow?: string;
  finishUrl?: string;
  finishBody?: Record<string, unknown>;
  practice?: { clearedTotal: number; previous: { word: string; definition: string } | null; used: number };
};

const TIER_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;

function storageKey(id: number) {
  return `ap:found:${id}`;
}
function hintKey(id: number) {
  return `ap:hints:${id}`;
}
const HINT_SECONDS_KEY = 'ap:hintSeconds';
const LISTEN_KEY = 'ap:listen';
const LISTEN_RATE_KEY = 'ap:listenRate';
const DEFAULT_HINT_SECONDS = 5;
const HINT_COOLDOWN = 5;
const HINT_CHOICES = [1, 2, 3, 4, 5, 6, 7];
const RATES = { slow: 0.6, normal: 0.9, fast: 1.3 } as const;
type Rate = keyof typeof RATES;

type PaidTier = 'letter' | 'starts' | 'reveal';
const PAID: Record<PaidTier, { name: string; what: string }> = {
  letter: { name: 'Letter Clue', what: 'the first letter and length of one word you are missing' },
  starts: { name: 'Starts-With Map', what: 'how many missing words start with each letter' },
  reveal: { name: 'Reveal a Word', what: 'one missing word. It fills its slot but never counts toward your rank or points' },
};

function readStore(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export default function Game({ puzzle, mode }: { puzzle: PublicPuzzle; mode?: GameMode }) {
  const isDaily = !mode;
  const isPractice = mode?.key === 'practice';
  const timed = !!mode?.endsAt;
  const router = useRouter();
  const [newBusy, setNewBusy] = useState(false);
  const [tiles, setTiles] = useState<string[]>(puzzle.letters);
  const [input, setInput] = useState('');
  const [found, setFound] = useState<string[]>([]);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [points, setPoints] = useState(0);
  const [me, setMe] = useState<Me | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [anim, setAnim] = useState<'shake' | 'lift' | null>(null);
  const [sound, setSound] = useState({ muted: false, effects: 0.8, celebrations: 0.8 });
  const [announce, setAnnounce] = useState('');
  const [alert, setAlert] = useState('');
  const [copied, setCopied] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintWords, setHintWords] = useState<string[] | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [hintSeconds, setHintSeconds] = useState(DEFAULT_HINT_SECONDS);
  const [hintWait, setHintWait] = useState(0);
  const hintReadyAt = useRef(0);
  const hintLocked = !!hintWords || hintWait > 0;
  const [paidNote, setPaidNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: 'hint'; tier: PaidTier } | { kind: 'practice' }>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [listen, setListen] = useState(false);
  const [rate, setRate] = useState<Rate>('normal');
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [timeUp, setTimeUp] = useState(false);
  const clockOffset = useRef(0);
  const minLen = puzzle.minLength;

  const inputRef = useRef<HTMLInputElement>(null);
  // Rapid fire: words queue up and are checked one after another, so the box clears right away.
  const foundRef = useRef<string[]>([]);
  const queueRef = useRef<string[]>([]);
  const drainingRef = useRef(false);
  useEffect(() => {
    foundRef.current = found;
  }, [found]);
  // Keep the cursor (and the phone keyboard) in the answer box when a game button is tapped.
  const typingRef = useRef(false);
  const holdFocus = (e: React.MouseEvent) => {
    if (document.activeElement === inputRef.current) {
      e.preventDefault();
      typingRef.current = true;
    }
  };
  const backToInput = () => {
    if (typingRef.current) inputRef.current?.focus();
    typingRef.current = false;
  };
  const boardRef = useRef<HTMLHeadingElement>(null);
  const confetti = useRef<ConfettiHandle>(null);
  const announceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const signedIn = !!me?.signedIn && !!me.profile?.username;
  const cleared = found.length + revealed.length >= puzzle.total;
  const lengths = useMemo(() => Object.keys(puzzle.lengths).map(Number).sort((a, b) => a - b), [puzzle.lengths]);
  const level = me?.profile?.lifetime_points != null ? levelFor(me.profile.lifetime_points) : null;

  // Screen reader announcements: clear then set so repeats are spoken.
  const say = useCallback((text: string) => {
    clearTimeout(announceTimer.current);
    setAnnounce('');
    announceTimer.current = setTimeout(() => setAnnounce(text), 60);
  }, []);
  const urgent = useCallback((text: string) => {
    setAlert('');
    setTimeout(() => setAlert(text), 60);
  }, []);

  useEffect(() => {
    setSound(loadSoundSettings());
    const saved = Number(readStore(HINT_SECONDS_KEY));
    if (HINT_CHOICES.includes(saved)) setHintSeconds(saved);
    setListen(readStore(LISTEN_KEY) === '1');
    const r = readStore(LISTEN_RATE_KEY) as Rate | null;
    if (r && r in RATES) setRate(r);
  }, []);

  // Sound pack chosen on the account page follows the player to every device.
  useEffect(() => {
    if (me?.signedIn && me.profile) setSoundPack(me.profile.equipped_sound ?? null);
  }, [me?.signedIn, me?.profile?.equipped_sound]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tile theme bought in the shop.
  useEffect(() => {
    const key = me?.profile?.equipped_theme?.replace(/^theme_/, '') ?? '';
    if (key) document.documentElement.dataset.tiles = key;
    else delete document.documentElement.dataset.tiles;
  }, [me?.profile?.equipped_theme]);

  // Count down the wait after a hint window closes.
  useEffect(() => {
    if (hintWords || hintReadyAt.current <= Date.now()) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((hintReadyAt.current - Date.now()) / 1000));
      setHintWait(left);
      return left;
    };
    tick();
    const id = setInterval(() => {
      if (tick() === 0) {
        clearInterval(id);
        play('hintReady');
      }
    }, 250);
    return () => clearInterval(id);
  }, [hintWords]);

  // Timed modes: the server's clock decides; the page just counts down and warns at 30, 10 and 5.
  useEffect(() => {
    if (!mode?.endsAt) return;
    if (mode.serverNow) clockOffset.current = new Date(mode.serverNow).getTime() - Date.now();
    const end = new Date(mode.endsAt).getTime();
    let last = -1;
    // The start sound plays once per run, not again on a reload.
    const startKey = `ap:timer:${mode.endsAt}`;
    try {
      if (end > Date.now() + clockOffset.current && !sessionStorage.getItem(startKey)) {
        sessionStorage.setItem(startKey, '1');
        play('timerStart');
      }
    } catch {}
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - (Date.now() + clockOffset.current)) / 1000));
      setTimeLeft(left);
      if (left !== last && [30, 10, 5].includes(left)) urgent(`${left} seconds left.`);
      if (left !== last && left === 10 && last !== -1) play('warning');
      last = left;
      if (left === 0) {
        clearInterval(id);
        setTimeUp(true);
      }
    };
    const id = setInterval(tick, 250);
    tick();
    return () => {
      clearInterval(id);
      stopLong();
    };
  }, [mode?.endsAt, mode?.serverNow, urgent]);

  useEffect(() => {
    if (!timeUp) return;
    stopLong();
    play('timeUp');
    urgent("Time's up!");
    (async () => {
      // Let any queued words finish first.
      for (let i = 0; i < 20 && drainingRef.current; i++) await new Promise((r) => setTimeout(r, 150));
      if (mode?.finishUrl) {
        await fetch(mode.finishUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mode.finishBody ?? {}),
        }).catch(() => null);
      }
      router.refresh();
    })();
  }, [timeUp]); // eslint-disable-line react-hooks/exhaustive-deps

  function changeHintSeconds(n: number) {
    setHintSeconds(n);
    writeStore(HINT_SECONDS_KEY, String(n));
  }

  function speakLetters(list = tiles) {
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(list.join(', '));
      u.rate = RATES[rate];
      u.lang = 'en-US';
      synth.speak(u);
    } catch {
      say(`Letters: ${list.join(', ')}`);
    }
  }

  function toggleListen(on: boolean) {
    setListen(on);
    writeStore(LISTEN_KEY, on ? '1' : '0');
    say(on ? 'Listen Mode on. Letters are hidden. Press Play letters, or Alt plus L, to hear them.' : 'Listen Mode off. Letters are showing.');
  }

  // Load progress: modes bring their own words; the daily puzzle checks the account, then guest words.
  useEffect(() => {
    let cancelled = false;
    if (mode) {
      setFound(mode.initialFound);
      foundRef.current = mode.initialFound;
      setPoints(mode.initialFound.reduce((s, w) => s + wordPoints(w.length, puzzle.sourceLength), 0));
      if (isPractice) {
        let fresh = false;
        try {
          fresh = sessionStorage.getItem('ap:room:new') === '1';
          sessionStorage.removeItem('ap:room:new');
        } catch {}
        if (fresh) {
          inputRef.current?.focus();
          const prev = mode.practice?.previous ? ` The last word was ${mode.practice.previous.word.toUpperCase()}.` : '';
          say(`New puzzle, ${puzzle.letters.length} letters: ${puzzle.letters.join(', ')}. ${puzzle.total} words to find.${prev}`);
        }
      }
      if (timed) {
        inputRef.current?.focus();
        say(`Go! ${puzzle.letters.length} letters: ${puzzle.letters.join(', ')}.`);
      }
      fetch('/api/me', { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => !cancelled && setMe(d))
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
    const local: string[] = (() => {
      try {
        return JSON.parse(localStorage.getItem(storageKey(puzzle.id)) || '[]');
      } catch {
        return [];
      }
    })();

    (async () => {
      const res = await fetch(`/api/me?puzzle=${puzzle.id}`, { cache: 'no-store' }).catch(() => null);
      const data: Me = res?.ok ? await res.json() : { signedIn: false };
      if (cancelled) return;
      setMe(data);
      if (data.signedIn && data.profile?.username) {
        let serverFound = data.play?.found ?? [];
        let play = data.play;
        const missing = local.filter((w) => !serverFound.includes(w));
        if (missing.length && puzzle.live) {
          await fetch('/api/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ puzzleId: puzzle.id, words: missing }) });
          const again = await fetch(`/api/me?puzzle=${puzzle.id}`, { cache: 'no-store' }).then((r) => r.json());
          if (cancelled) return;
          setMe(again);
          play = again.play ?? play;
          serverFound = again.play?.found ?? serverFound;
          try {
            localStorage.removeItem(storageKey(puzzle.id));
          } catch {}
        }
        setFound(serverFound);
        setRevealed(play?.revealed ?? []);
        setHintsUsed(play?.hints_used ?? 0);
        setPoints(play?.points ?? 0);
      } else {
        setFound(local);
        setHintsUsed(Number(readStore(hintKey(puzzle.id)) || 0));
        setPoints(local.reduce((s, w) => s + wordPoints(w.length, puzzle.sourceLength), 0));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [puzzle.id, puzzle.live, puzzle.sourceLength]); // eslint-disable-line react-hooks/exhaustive-deps

  const usedTiles = useMemo(() => {
    const used = new Set<number>();
    for (const ch of input.toUpperCase()) {
      const idx = tiles.findIndex((t, i) => t === ch && !used.has(i));
      if (idx >= 0) used.add(idx);
    }
    return used;
  }, [input, tiles]);

  const clampToLetters = useCallback(
    (value: string) => {
      const pool = tiles.map((t) => t.toLowerCase());
      let out = '';
      for (const ch of value.toLowerCase().replace(/[^a-z]/g, '')) {
        const i = pool.indexOf(ch);
        if (i >= 0) {
          pool.splice(i, 1);
          out += ch;
        }
      }
      return out;
    },
    [tiles],
  );

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    primeAudio();
    const next = clampToLetters(e.target.value);
    if (next.length > input.length) play('type');
    else if (next.length < input.length) play('remove');
    else if (e.target.value.length > input.length) {
      const ch = e.target.value.slice(-1).toUpperCase();
      say(/[A-Z]/.test(ch) ? `No ${ch} left` : 'Letters only');
    }
    setInput(next);
    if (feedback) setFeedback(null);
  }

  function tapTile(i: number) {
    primeAudio();
    if (usedTiles.has(i)) return;
    setInput((v) => v + tiles[i].toLowerCase());
    play('type');
    if (feedback) setFeedback(null);
  }

  function backspace() {
    if (!input) return;
    setInput((v) => v.slice(0, -1));
    play('remove');
  }

  function clearInput() {
    if (!input) return;
    setInput('');
    play('remove');
    say('Cleared');
    inputRef.current?.focus();
  }

  const shuffle = useCallback(() => {
    primeAudio();
    setTiles((t) => {
      const a = [...t];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      say(`Shuffled: ${a.join(', ')}`);
      return a;
    });
    play('shuffle');
  }, [say]);

  function flash(kind: 'shake' | 'lift') {
    setAnim(kind);
    setTimeout(() => setAnim(null), kind === 'shake' ? 420 : 380);
  }

  function remainingSummary(list = found) {
    return lengths
      .map((len) => {
        const left = puzzle.lengths[len] - list.filter((w) => w.length === len).length - revealed.filter((w) => w.length === len).length;
        return `${len} letters: ${left} left`;
      })
      .join('. ');
  }

  function submit() {
    primeAudio();
    backToInput();
    const word = input.toLowerCase();
    if (!word || timeUp) return;
    if (word.length < minLen) {
      play('wrong');
      flash('shake');
      setFeedback({ kind: 'wrong', text: `Words need at least ${minLen} letters.` });
      say(`Too short. Words need at least ${minLen} letters.`);
      return;
    }
    setInput('');
    if (foundRef.current.includes(word) || queueRef.current.includes(word) || revealed.includes(word)) {
      play('repeat');
      const text = revealed.includes(word) ? `${word.toUpperCase()} was revealed, so it doesn't count.` : `Already found ${word.toUpperCase()}`;
      setFeedback({ kind: 'repeat', text });
      say(revealed.includes(word) ? text : `${word.toUpperCase()}, already found.`);
      document.getElementById(`w-${word}`)?.classList.add('pulse');
      setTimeout(() => document.getElementById(`w-${word}`)?.classList.remove('pulse'), 900);
      return;
    }
    queueRef.current.push(word);
    void drainQueue();
  }

  async function drainQueue() {
    if (drainingRef.current) return;
    drainingRef.current = true;
    while (queueRef.current.length) await checkWord(queueRef.current[0]).finally(() => queueRef.current.shift());
    drainingRef.current = false;
  }

  function extrasNote(data: any) {
    let note = '';
    if (data.freeze_used) note += ` A Streak Freeze kept your streak going.`;
    if (data.level_up) note += ` Level up! You're now ${/^[aeiou]/i.test(data.level_up) ? 'an' : 'a'} ${data.level_up}.`;
    if (Array.isArray(data.badges) && data.badges.length) note += ` Badge earned: ${data.badges.join(', ')}.`;
    return note;
  }

  async function checkWord(word: string) {
    const res = await fetch(mode?.guessUrl ?? '/api/guess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ puzzleId: puzzle.id, word, listen: isDaily && listen, ...(mode?.extra ?? {}) }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;

    if (!data) {
      setFeedback({ kind: 'info', text: `Connection problem. ${word.toUpperCase()} wasn't checked; try it again.` });
      say(`Connection problem. ${word.toUpperCase()} wasn't checked; try it again.`);
      return;
    }

    if (data.status === 'correct') {
      const prev = foundRef.current;
      const nextFound = [...prev, word];
      foundRef.current = nextFound;
      const total = puzzle.total;
      const before = prev.length / total;
      const after = nextFound.length / total;
      setFound(nextFound);
      setPoints((p) => (typeof data.score === 'number' ? data.score : p + data.points));
      if (isDaily && !data.saved) writeStore(storageKey(puzzle.id), JSON.stringify(nextFound));
      flash('lift');

      const isCleared = nextFound.length + revealed.length >= total;
      if (isCleared) {
        play('cleared');
        confetti.current?.burst(220);
      } else if (data.full) {
        play('full');
        confetti.current?.burst(120);
      } else {
        play('correct', word.length);
        confetti.current?.burst(24);
        if (before < 0.5 && after >= 0.5) setTimeout(() => play('half'), 260);
        else if ([0.25, 0.75].some((m) => before < m && after >= m)) setTimeout(() => play('milestone'), 260);
        else if (data.tokens_earned) setTimeout(() => play('tokens'), 260);
      }

      const tokenNote = data.tokens_earned ? ` Plus ${data.tokens_earned} tokens.` : '';
      const label = data.full ? 'Full Anagram! ' : '';
      setFeedback({ kind: data.full ? 'full' : 'correct', text: `${label}${word.toUpperCase()} +${data.points}` });
      say(
        (isCleared
          ? `${word.toUpperCase()}, correct. Board cleared! You found all ${total} words.${tokenNote}`
          : `${label}${word.toUpperCase()}, correct, ${word.length} letters, ${data.points} points. ${nextFound.length} of ${total} found.${tokenNote}`) + extrasNote(data),
      );
      if (data.tokens_earned) setMe((m) => (m?.profile ? { ...m, profile: { ...m.profile, tokens: m.profile.tokens + data.tokens_earned } } : m));
      return;
    }

    const messages: Record<string, string> = {
      wrong: `${word.toUpperCase()} is not in ${isDaily ? "today's" : "this puzzle's"} list.`,
      stale: 'This puzzle was replaced with a new one. Reloading.',
      repeat: `Already found ${word.toUpperCase()}.`,
      revealed: `${word.toUpperCase()} was revealed, so it doesn't count.`,
      short: `Words need at least ${minLen} letters.`,
      letters: "Those letters aren't all in the puzzle.",
      closed: 'This puzzle has closed.',
      time_up: "Time's up. That word didn't make it.",
      slow_down: `Slow down a little. ${word.toUpperCase()} wasn't checked; try it again.`,
    };
    const text = messages[data.status] ?? 'Something went wrong. Try again.';
    if (data.status === 'stale') router.refresh();
    if (data.status === 'repeat' || data.status === 'revealed') play('repeat');
    else play('wrong');
    flash('shake');
    setFeedback({ kind: data.status === 'repeat' ? 'repeat' : 'wrong', text });
    say(text);
  }

  // Keyboard shortcuts. Alt (Option on Mac) plus a letter, using key codes so Mac works.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const actions: Record<string, () => void> = {
        KeyS: shuffle,
        KeyL: () => (listen ? speakLetters() : say(`Letters: ${tiles.join(', ')}`)),
        KeyR: () => say(remainingSummary()),
        KeyB: () => boardRef.current?.focus(),
        KeyW: () => inputRef.current?.focus(),
        KeyK: () => say(signedIn ? `${me?.profile?.tokens ?? 0} Party Tokens.` : 'Sign in to earn Party Tokens.'),
        KeyM: () => {
          const next = saveSoundSettings({ muted: !sound.muted });
          setSound(next);
          say(next.muted ? 'Sound off' : 'Sound on');
        },
      };
      if (mode?.hintUrl !== null) actions.KeyH = useHint;
      if (isPractice) actions.KeyN = () => newPuzzle(false);
      if (timed) actions.KeyT = () => say(timeLeft === null ? '' : `${timeLeft} seconds left.`);
      const fn = actions[e.code];
      if (fn) {
        e.preventDefault();
        fn();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function useHint() {
    primeAudio();
    if (cleared || hintBusy || timeUp) return;
    if (hintWords) {
      say('The hint is still showing.');
      return;
    }
    const wait = Math.ceil((hintReadyAt.current - Date.now()) / 1000);
    if (wait > 0) {
      const text = `Next hint in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`;
      setFeedback({ kind: 'info', text });
      say(text);
      return;
    }
    setHintBusy(true);
    const res = await fetch(mode?.hintUrl ?? '/api/hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ puzzleId: puzzle.id, found }),
    }).catch(() => null);
    setHintBusy(false);
    const data = res ? await res.json().catch(() => null) : null;
    if (!data || data.status !== 'ok') {
      const msg: Record<string, string> = {
        all_found: 'You already found every word!',
        closed: 'This puzzle has closed.',
        slow_down: 'Wait a few seconds before the next hint.',
      };
      const text = msg[data?.status] ?? 'Hint unavailable right now. Try again.';
      setFeedback({ kind: 'info', text });
      say(text);
      return;
    }
    const used = data.guest ? hintsUsed + 1 : data.hints_used;
    setHintsUsed(used);
    if (data.guest && isDaily) writeStore(hintKey(puzzle.id), String(used));
    const words: string[] = data.words.map((w: string) => w.toUpperCase());
    const secs = hintSeconds;
    hintReadyAt.current = Date.now() + (secs + HINT_COOLDOWN) * 1000;
    setHintWords(words);
    play('hint');
    const list = words.length > 1 ? `${words.slice(0, -1).join(', ')}, and ${words[words.length - 1]}` : words[0];
    say(`Hint: ${list}. Some of these you may already have.`);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHintWords(null), secs * 1000);
  }

  async function buyPaidHint(tier: PaidTier) {
    setConfirmBusy(true);
    const res = await fetch('/api/hint/paid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ puzzleId: puzzle.id, tier }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    setConfirmBusy(false);
    setConfirm(null);
    if (!data || data.status !== 'ok') {
      const msg: Record<string, string> = {
        insufficient: `You need ${COSTS.hints[tier]} tokens for that.`,
        all_found: 'There are no missing words left.',
        closed: 'This puzzle has closed.',
      };
      const text = msg[data?.status] ?? 'That hint did not go through. Your tokens were not spent.';
      setPaidNote(text);
      say(text);
      return;
    }
    setHintsUsed((n) => n + 1);
    setMe((m) => (m?.profile ? { ...m, profile: { ...m.profile, tokens: m.profile.tokens - data.cost } } : m));
    play('hint');
    let text = '';
    if (tier === 'letter') text = `Letter Clue: a ${data.length}-letter word that starts with ${data.letter}.`;
    if (tier === 'starts') {
      const parts = Object.entries(data.starts as Record<string, number>).map(([l, n]) => `${l}: ${n}`);
      text = `Missing words by first letter. ${parts.join(', ')}.`;
    }
    if (tier === 'reveal') {
      setRevealed((r) => [...r, data.word]);
      text = `Revealed: ${String(data.word).toUpperCase()}. It fills its slot but doesn't count toward rank or points.`;
    }
    setPaidNote(text);
    say(text);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  async function newPuzzle(pay: boolean) {
    primeAudio();
    if (newBusy) return;
    setNewBusy(true);
    say('Getting a new puzzle.');
    const res = await fetch('/api/room/new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pay }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (data?.status === 'limit') {
      setNewBusy(false);
      setConfirm({ kind: 'practice' });
      return;
    }
    if (!res?.ok || data?.status !== 'ok') {
      setNewBusy(false);
      setConfirm(null);
      const text =
        data?.status === 'insufficient'
          ? `You need ${COSTS.practiceExtra} tokens for another practice puzzle today.`
          : res?.status === 429
            ? 'Slow down a little, then try again.'
            : 'Could not get a new puzzle. Try again.';
      setFeedback({ kind: 'info', text });
      say(text);
      return;
    }
    setConfirm(null);
    try {
      sessionStorage.setItem('ap:room:new', '1');
    } catch {}
    play('newRound');
    router.refresh();
  }

  async function share() {
    const head = puzzle.kind === 'daily' ? `Anagram Party #${puzzle.number}` : 'Anagram Party Bonus Round';
    const marks = [
      me?.profile?.current_streak ? `${me.profile.current_streak}-day streak` : '',
      level ? level.name : '',
      listen ? 'played by ear 👂' : '',
      hintsUsed === 0 ? 'no hints' : '',
    ].filter(Boolean);
    const text = `${head}, ${TIER_LABEL[puzzle.tier]}\n${found.length} of ${puzzle.total} words found${cleared ? ', board cleared!' : ''}${marks.length ? `\n${marks.join(' · ')}` : ''}\n${location.host}`;
    try {
      if (navigator.share && /Mobi|iPhone|Android/i.test(navigator.userAgent)) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setCopied(true);
      say('Result copied. Paste it anywhere.');
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  }

  const pct = Math.round(((found.length + revealed.length) / puzzle.total) * 100);
  const title = mode?.title ?? (puzzle.kind === 'daily' ? `Puzzle #${puzzle.number}` : 'Bonus Round');
  const showHint = mode?.hintUrl !== null;
  const practiceLeft = mode?.practice ? Math.max(0, FREE_PRACTICE - mode.practice.used) : 0;
  const canPayHints = isDaily && signedIn && !cleared && (puzzle.live || puzzle.kind === 'daily');

  return (
    <div className="game">
      <Confetti ref={confetti} />

      <div className="game-meta">
        <p className="eyebrow">
          {mode?.eyebrow ?? (puzzle.live ? 'Daily Party' : puzzle.kind === 'bonus' ? 'Bonus Round, unranked' : 'Archive, unranked')}
          <span className={`badge badge-${puzzle.tier}`}>{TIER_LABEL[puzzle.tier]}</span>
          {minLen === 3 && <span className="badge badge-three">3-letter words count</span>}
          {puzzle.theme && <span className="badge badge-theme">Theme: {puzzle.theme}</span>}
        </p>
        <h1 className="game-title">{title}</h1>
        {puzzle.live && (
          <p className="reset">
            <Countdown />
          </p>
        )}
        {timed && timeLeft !== null && (
          <p className={`timer ${timeLeft <= 10 ? 'timer-low' : ''}`} aria-hidden="true">
            {timeUp ? "Time's up!" : `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`}
          </p>
        )}
        {isPractice && mode?.practice && (
          <div className="room-bar">
            <button type="button" className="btn" onClick={() => newPuzzle(false)} disabled={newBusy} aria-describedby="new-help">
              {newBusy ? 'Getting a new puzzle…' : 'Give me a new puzzle'}
            </button>
            <p id="new-help" className="muted">
              Starts a different puzzle from the beginning. Words found on this one are cleared. Alt plus N works too.{' '}
              {practiceLeft > 0
                ? `${practiceLeft} free ${practiceLeft === 1 ? 'puzzle' : 'puzzles'} left today.`
                : `Free puzzles are used up for today; another costs ${COSTS.practiceExtra} tokens.`}
              {mode.practice.clearedTotal > 0 && ` Puzzles you've cleared in Practice: ${mode.practice.clearedTotal}.`}
            </p>
            {mode.practice.previous && (
              <p className="muted">
                Last puzzle&apos;s word: <strong>{mode.practice.previous.word.toUpperCase()}</strong>. {mode.practice.previous.definition}
              </p>
            )}
          </div>
        )}
      </div>

      <section aria-labelledby="letters-h" className="letters-wrap">
        <h2 id="letters-h" className="sr-only">
          {isDaily ? <>Today&apos;s letters</> : 'The letters'}
        </h2>
        {listen ? (
          <div className="listen-box">
            <p>Listen Mode: the letters are hidden. {tiles.length} letters.</p>
            <button type="button" className="btn btn-primary" onMouseDown={holdFocus} onClick={() => { primeAudio(); speakLetters(); backToInput(); }}>
              Play letters
            </button>
          </div>
        ) : (
          <ul className={`tiles ${anim === 'shake' ? 'shake' : ''}`} aria-label={`${tiles.length} letters`}>
            {tiles.map((t, i) => {
              const used = usedTiles.has(i);
              return (
                <li key={i}>
                  <button
                    type="button"
                    className={`tile tile-${i % 4} ${used ? 'used' : ''}`}
                    onMouseDown={holdFocus}
                    onClick={() => {
                      tapTile(i);
                      backToInput();
                    }}
                    aria-label={`${t}, ${used ? 'used' : 'available'}`}
                    aria-disabled={used}
                  >
                    {t}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="definition">
          {puzzle.partOfSpeech && <em>{puzzle.partOfSpeech}. </em>}
          {puzzle.definition}
        </p>
      </section>

      <form
        className="entry"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        aria-label="Enter a word"
      >
        <label htmlFor="word" className="entry-label">
          Your word
        </label>
        <div className={`entry-row ${anim === 'shake' ? 'shake' : ''} ${anim === 'lift' ? 'lift' : ''}`}>
          <input
            id="word"
            ref={inputRef}
            value={input.toUpperCase()}
            onChange={onInputChange}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                clearInput();
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            readOnly={timeUp}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            inputMode="text"
            enterKeyHint="send"
            maxLength={puzzle.sourceLength}
            aria-describedby="entry-help"
            className="entry-input"
          />
          <button type="button" className="btn btn-ghost" onMouseDown={holdFocus} onClick={() => { backspace(); backToInput(); }} aria-label="Delete last letter" disabled={!input}>
            ⌫
          </button>
        </div>
        <p id="entry-help" className="sr-only">
          Type letters from the puzzle. Words need at least {minLen} letters. Enter submits, Escape clears. Alt plus R reads how many words are left.
          {showHint ? ' Alt plus H uses a hint.' : ''}
          {timed ? ' Alt plus T reads the time left.' : ''}
        </p>
        <div className="entry-actions">
          <button type="button" className="btn" onMouseDown={holdFocus} onClick={() => { shuffle(); backToInput(); }}>
            Shuffle letters
          </button>
          <button type="button" className="btn" onMouseDown={holdFocus} onClick={() => { clearInput(); backToInput(); }} disabled={!input}>
            Clear answer
          </button>
          {showHint && (
            <button
              type="button"
              className="btn btn-hint"
              onMouseDown={holdFocus}
              onClick={() => {
                useHint();
                backToInput();
              }}
              disabled={cleared}
              aria-disabled={hintLocked || hintBusy || undefined}
              aria-describedby="hint-help"
            >
              {hintWords ? 'Hint showing' : hintWait > 0 ? `Hint in ${hintWait}` : 'Hint'}
            </button>
          )}
          <button type="submit" className="btn btn-primary" onMouseDown={holdFocus} disabled={!input || timeUp}>
            Submit word
          </button>
        </div>
        {showHint && (
          <p id="hint-help" className="sr-only">
            Free hint: shows 3 answers for {hintSeconds} {hintSeconds === 1 ? 'second' : 'seconds'}. Some may be words you already found. After it closes, wait {HINT_COOLDOWN} seconds for the next one.{puzzle.live ? ' Any hint is marked next to your name on the leaderboard.' : ''}
          </p>
        )}
        {hintWords && (
          <div className="hint-panel" aria-hidden="true">
            <span className="hint-label">Try</span>
            {hintWords.map((w) => (
              <span key={w} className="hint-word">
                {w}
              </span>
            ))}
            <span className="hint-timer" style={{ animationDuration: `${hintSeconds}s` }} />
          </div>
        )}
        <p className={`feedback ${feedback ? `fb-${feedback.kind}` : ''}`} aria-hidden="true">
          {feedback?.text ?? ' '}
        </p>
      </form>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announce}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {alert}
      </div>

      {canPayHints && (
        <details className="paid-hints">
          <summary>More hints for tokens</summary>
          <p className="muted">These are on top of the free hint. Any hint puts the &ldquo;used hints&rdquo; note by your name on today&apos;s board.</p>
          <ul className="paid-list">
            {(Object.keys(PAID) as PaidTier[]).map((t) => (
              <li key={t}>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => setConfirm({ kind: 'hint', tier: t })}
                  aria-describedby={`ph-${t}`}
                  aria-disabled={(me?.profile?.tokens ?? 0) < COSTS.hints[t] || undefined}
                >
                  {PAID[t].name}, {COSTS.hints[t]} tokens
                </button>
                <span id={`ph-${t}`} className="muted">
                  {' '}
                  Shows {PAID[t].what}.
                  {(me?.profile?.tokens ?? 0) < COSTS.hints[t] ? ` You need ${COSTS.hints[t] - (me?.profile?.tokens ?? 0)} more tokens.` : ''}
                </span>
              </li>
            ))}
          </ul>
          {paidNote && <p className="paid-note">{paidNote}</p>}
        </details>
      )}

      <section className="progress" aria-label="Progress">
        <dl className="stats">
          <div>
            <dt>Found</dt>
            <dd>
              {found.length} <span className="of">of {puzzle.total}</span>
            </dd>
          </div>
          <div>
            <dt>Points</dt>
            <dd>{points}</dd>
          </div>
          {signedIn && (
            <>
              {isDaily && (
                <div>
                  <dt>Streak</dt>
                  <dd>{me?.profile?.current_streak ?? 0}</dd>
                </div>
              )}
              <div>
                <dt>Tokens</dt>
                <dd>{me?.profile?.tokens ?? 0}</dd>
              </div>
              {level && (
                <div>
                  <dt>Level</dt>
                  <dd className="level-dd">{level.name}</dd>
                </div>
              )}
            </>
          )}
        </dl>
        <div
          className="bar"
          role="progressbar"
          aria-label="Words found"
          aria-valuemin={0}
          aria-valuemax={puzzle.total}
          aria-valuenow={found.length + revealed.length}
          aria-valuetext={`${found.length} of ${puzzle.total} found${revealed.length ? `, ${revealed.length} revealed` : ''}, ${pct} percent`}
        >
          <span style={{ width: `${pct}%` }} />
        </div>
      </section>

      {me && !signedIn && puzzle.live && (
        <aside className="callout">
          {me.signedIn ? (
            <p>
              Pick a player name to save your words and join the leaderboard. <Link href="/account">Choose a name</Link>
            </p>
          ) : (
            <p>
              Playing as a guest. <Link href="/account">Sign in</Link> to save your words, earn Party Tokens, and get on the leaderboard. Words you find now carry over.
            </p>
          )}
        </aside>
      )}

      {cleared && !timed && (
        <section className="party-complete" aria-labelledby="pc-h">
          <h2 id="pc-h" tabIndex={-1}>
            Party Complete!
          </h2>
          <p>
            You found all {puzzle.total} words{revealed.length ? `, with ${revealed.length} revealed` : ''}.
          </p>
          {isPractice && (
            <button type="button" className="btn btn-primary" onClick={() => newPuzzle(false)} disabled={newBusy}>
              Get a new puzzle
            </button>
          )}
        </section>
      )}

      <section className="board" aria-labelledby="board-h">
        <div className="board-head">
          <h2 id="board-h" ref={boardRef} tabIndex={-1}>
            Your words
          </h2>
          {isDaily && (
            <button type="button" className="btn btn-small" onClick={share} disabled={!found.length}>
              {copied ? 'Copied!' : 'Share result'}
            </button>
          )}
        </div>
        <div className="groups">
          {lengths.map((len) => {
            const words = found.filter((w) => w.length === len).sort();
            const shown = revealed.filter((w) => w.length === len).sort();
            const totalLen = puzzle.lengths[len];
            const isFull = len === puzzle.sourceLength;
            return (
              <section key={len} className={`group ${isFull ? 'group-full' : ''}`} aria-labelledby={`g-${len}`}>
                <h3 id={`g-${len}`}>
                  {len} letters{isFull ? ', Full Anagram' : ''}, {words.length} of {totalLen} found{shown.length ? `, ${shown.length} revealed` : ''}
                </h3>
                <ul className="slots">
                  {words.map((w) => (
                    <li key={w} id={`w-${w}`} className={`slot filled ${isFull ? 'gold' : ''}`}>
                      {w.toUpperCase()}
                    </li>
                  ))}
                  {shown.map((w) => (
                    <li key={`r-${w}`} id={`w-${w}`} className="slot revealed">
                      {w.toUpperCase()}
                      <span className="sr-only">, revealed</span>
                    </li>
                  ))}
                  {Array.from({ length: Math.max(0, totalLen - words.length - shown.length) }).map((_, i) => (
                    <li key={`e${i}`} className="slot empty" aria-hidden="true">
                      {'•'.repeat(len)}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </section>

      <details className="sound-panel">
        <summary>Settings</summary>
        <div className="sound-controls">
          <label className="check">
            <input type="checkbox" checked={listen} onChange={(e) => toggleListen(e.target.checked)} />
            Listen Mode (hide the letters and hear them instead)
          </label>
          <label>
            Letter speed
            <select
              value={rate}
              onChange={(e) => {
                setRate(e.target.value as Rate);
                writeStore(LISTEN_RATE_KEY, e.target.value);
              }}
            >
              <option value="slow">Slow</option>
              <option value="normal">Normal</option>
              <option value="fast">Fast</option>
            </select>
          </label>
          {showHint && (
            <label>
              Show hints for
              <select value={hintSeconds} onChange={(e) => changeHintSeconds(Number(e.target.value))}>
                {HINT_CHOICES.map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'second' : 'seconds'}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={sound.muted} onChange={(e) => setSound(saveSoundSettings({ muted: e.target.checked }))} />
            Mute all sounds
          </label>
          <label>
            Effects volume
            <input type="range" min={0} max={1} step={0.1} value={sound.effects} onChange={(e) => setSound(saveSoundSettings({ effects: Number(e.target.value) }))} />
          </label>
          <label>
            Celebrations volume
            <input type="range" min={0} max={1} step={0.1} value={sound.celebrations} onChange={(e) => setSound(saveSoundSettings({ celebrations: Number(e.target.value) }))} />
          </label>
          <button type="button" className="btn btn-small" onClick={() => { primeAudio(); play('full'); }}>
            Test sound
          </button>
        </div>
      </details>

      <details className="shortcuts">
        <summary>Keyboard shortcuts</summary>
        <ul>
          <li><kbd>Enter</kbd> submit word</li>
          <li><kbd>Escape</kbd> clear answer</li>
          <li><kbd>Alt</kbd> + <kbd>S</kbd> shuffle letters</li>
          {showHint && <li><kbd>Alt</kbd> + <kbd>H</kbd> use a hint</li>}
          <li><kbd>Alt</kbd> + <kbd>L</kbd> read the letters (in Listen Mode, play them)</li>
          <li><kbd>Alt</kbd> + <kbd>R</kbd> read words left by length</li>
          <li><kbd>Alt</kbd> + <kbd>B</kbd> jump to your words</li>
          <li><kbd>Alt</kbd> + <kbd>W</kbd> jump to the answer field</li>
          <li><kbd>Alt</kbd> + <kbd>K</kbd> read your token balance</li>
          <li><kbd>Alt</kbd> + <kbd>M</kbd> mute or unmute</li>
          {timed && <li><kbd>Alt</kbd> + <kbd>T</kbd> read the time left</li>}
          {isPractice && <li><kbd>Alt</kbd> + <kbd>N</kbd> new puzzle</li>}
        </ul>
        <p className="muted">On a Mac, use Option instead of Alt.</p>
      </details>

      <ConfirmDialog
        open={!!confirm}
        busy={confirmBusy || newBusy}
        title={confirm?.kind === 'hint' ? PAID[confirm.tier].name : 'Another practice puzzle'}
        body={
          confirm?.kind === 'hint'
            ? `Spend ${COSTS.hints[confirm.tier]} tokens to see ${PAID[confirm.tier].what}. You have ${me?.profile?.tokens ?? 0} tokens.`
            : `You've used your ${FREE_PRACTICE} free practice puzzles today. Another one costs ${COSTS.practiceExtra} tokens. You have ${me?.profile?.tokens ?? 0} tokens.`
        }
        confirmLabel={confirm?.kind === 'hint' ? `Spend ${COSTS.hints[confirm.tier]} tokens` : `Spend ${COSTS.practiceExtra} tokens`}
        onConfirm={() => (confirm?.kind === 'hint' ? buyPaidHint(confirm.tier) : newPuzzle(true))}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
