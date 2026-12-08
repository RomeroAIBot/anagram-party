import type { Metadata } from 'next';
import Link from 'next/link';
import Game from '@/components/Game';
import PartyRoom from '@/components/PartyRoom';
import { requirePlayer } from '@/lib/api';
import { getPartyRoom, partyPlayers } from '@/lib/modes';
import { getRoomRow, roomToPublic } from '@/lib/room';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Party Room' };

export default async function PartyRoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const p = await requirePlayer();
  const room = await getPartyRoom(code);
  if (!room) {
    return (
      <div className="page">
        <h1>Room not found</h1>
        <p>
          Check the code, or <Link href="/party">make a new room</Link>.
        </p>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="page">
        <h1>Party Room {room.code.split('').join(' ')}</h1>
        <p>
          <Link href="/account">Sign in or make a free account</Link>, then come back to this link to join.
        </p>
      </div>
    );
  }
  const players = await partyPlayers(room.id);
  const me = players.find((x) => x.userId === p.user.id);
  const row = await getRoomRow(room.room_puzzle_id);
  const spoken = room.code.split('').join(' ');

  const scoreboard = (
    <PartyRoom
      code={room.code}
      status={room.status}
      isHost={room.host_id === p.user.id}
      joined={!!me}
      seconds={room.seconds}
      word={room.status === 'done' && row ? row.word : null}
      definition={room.status === 'done' && row ? row.definition : null}
      total={row?.total ?? 0}
    />
  );

  if (room.status === 'playing' && me && row) {
    const puzzle = { ...roomToPublic(row), id: room.id };
    return (
      <>
        <Game
          key={`party-${room.id}`}
          puzzle={puzzle}
          mode={{
            key: 'party',
            title: `Party Room ${room.code}`,
            eyebrow: `Live party, ${players.length} ${players.length === 1 ? 'player' : 'players'}`,
            guessUrl: '/api/party/guess',
            extra: { roomId: room.id },
            hintUrl: null,
            initialFound: me.found,
            endsAt: room.ends_at,
            serverNow: new Date().toISOString(),
          }}
        />
        <div className="page">{scoreboard}</div>
      </>
    );
  }

  return (
    <div className="page">
      <h1>
        Party Room <span aria-hidden="true">{room.code}</span>
        <span className="sr-only">{spoken}</span>
      </h1>
      {scoreboard}
    </div>
  );
}
