import 'server-only';
import { readData } from './datafile';

// Word Book definitions from WordNet (engine/out/defs.json), loaded once per server.
let defs: Record<string, string> | null = null;
export async function define(word: string): Promise<string | null> {
  if (!defs) defs = readData<Record<string, string>>('defs.json');
  return defs[word] ?? null;
}

export async function dictionarySize(): Promise<number> {
  return readData<{ words: number }>('dict-size.json').words;
}
