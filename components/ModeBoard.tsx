import PlayerName from './PlayerName';

export type ModeBoardEntry = { username: string; flair: string | null; lifetime_points: number; cells: (string | number)[]; me?: boolean };

// Accessible ranking table used by the mode pages.
export default function ModeBoard({ caption, columns, rows, empty }: { caption: string; columns: string[]; rows: ModeBoardEntry[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <table className="board-table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="num">Rank</th>
          <th scope="col">Player</th>
          {columns.map((c) => (
            <th key={c} scope="col" className="num">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.username} className={r.me ? 'me' : undefined}>
            <td className="num">{i + 1}</td>
            <th scope="row">
              <PlayerName name={r.username} flair={r.flair} lifetimePoints={r.lifetime_points} />
              {r.me && <span className="sr-only"> (you)</span>}
            </th>
            {r.cells.map((c, k) => (
              <td key={k} className="num">
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
