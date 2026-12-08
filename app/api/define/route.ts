import { json } from '@/lib/api';
import { define } from '@/lib/defs';

export async function GET(req: Request) {
  const word = (new URL(req.url).searchParams.get('word') ?? '').toLowerCase();
  if (!/^[a-z]{2,15}$/.test(word)) return json({ status: 'invalid' }, 400);
  return json({ word, definition: await define(word) });
}
