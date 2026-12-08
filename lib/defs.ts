import 'server-only';

// Word Book definitions from WordNet (engine/out/defs.json), loaded once per server.
let defs: Record<string, string> | null = null;
export async function define(word: string): Promise<string | null> {
  if (!defs) defs = (await import('@/engine/out/defs.json')).default as Record<string, string>;
  return defs[word] ?? null;
}

export async function dictionarySize(): Promise<number> {
  return ((await import('@/engine/out/dict-size.json')).default as { words: number }).words;
}
