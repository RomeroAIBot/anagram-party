import type { Metadata } from 'next';
import Link from 'next/link';
import PartyStart from '@/components/PartyStart';
import { requirePlayer } from '@/lib/api';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Live Party Rooms' };

export default async function PartyPage() {
  const p = await requirePlayer();
  return (
    <div className="page">
      <h1>Live Party Rooms</h1>
      <p>
        One word, one clock, up to 10 friends. The host makes a room and shares the 5-letter code. Everyone plays the same word at the same time, and the scoreboard updates as words land. You&apos;ll hear when someone finds a word, but never which word; that can be turned off in the room.
      </p>
      {p ? (
        <PartyStart />
      ) : (
        <p>
          <Link href="/account">Sign in or make a free account</Link> to host or join a room.
        </p>
      )}
    </div>
  );
}
