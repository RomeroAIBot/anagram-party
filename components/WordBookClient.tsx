'use client';
import { useMemo, useState } from 'react';

// Searchable alphabetical list. Choosing a word loads its WordNet definition.
export default function WordBookClient({ words }: { words: string[] }) {
  const [q, setQ] = useState('');
  const [defs, setDefs] = useState<Record<string, string | null>>({});
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? words.filter((w) => w.includes(t)) : words;
  }, [q, words]);
  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const w of shown) g.set(w[0], [...(g.get(w[0]) ?? []), w]);
    return [...g.entries()];
  }, [shown]);

  async function lookup(w: string) {
    if (w in defs) return;
    const r = await fetch(`/api/define?word=${encodeURIComponent(w)}`).then((x) => x.json()).catch(() => null);
    setDefs((d) => ({ ...d, [w]: r?.definition ?? null }));
  }

  return (
    <>
      <label className="form">
        Search your words
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false} />
      </label>
      <p role="status" aria-live="polite" className="muted">
        {q ? `${shown.length} ${shown.length === 1 ? 'word matches' : 'words match'}.` : ''}
      </p>
      {groups.map(([letter, list]) => (
        <section key={letter} className="card" aria-labelledby={`wb-${letter}`}>
          <h2 id={`wb-${letter}`}>
            {letter.toUpperCase()}, {list.length} {list.length === 1 ? 'word' : 'words'}
          </h2>
          <ul className="wordbook">
            {list.map((w) => (
              <li key={w}>
                <details onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && lookup(w)}>
                  <summary>{w.toUpperCase()}</summary>
                  <p>{w in defs ? defs[w] ?? 'No definition on file.' : 'Loading…'}</p>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
