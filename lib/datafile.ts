import 'server-only';
import fs from 'node:fs';
import path from 'node:path';

// Reads a generated data file from engine/out at run time instead of bundling it,
// which keeps the build small enough for a 1 GB server. next.config.mjs ships these files.
const cache = new Map<string, unknown>();
export function readData<T>(name: string): T {
  if (!cache.has(name)) cache.set(name, JSON.parse(fs.readFileSync(path.join(process.cwd(), 'engine', 'out', name), 'utf8')));
  return cache.get(name) as T;
}
