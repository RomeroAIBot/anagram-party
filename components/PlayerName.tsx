import { FLAIRS } from '@/lib/catalog';
import { levelFor } from '@/lib/scoring';

// A player's name as it shows on every board: flair symbol (read by screen readers as a word),
// gold name at the top level, and an optional level label.
export default function PlayerName({
  name,
  flair,
  lifetimePoints,
  showLevel = false,
}: {
  name: string;
  flair?: string | null;
  lifetimePoints?: number | null;
  showLevel?: boolean;
}) {
  const f = flair ? FLAIRS[flair] : null;
  const level = lifetimePoints != null ? levelFor(lifetimePoints) : null;
  return (
    <>
      <span className={level?.index === 5 ? 'gold-name' : undefined}>{name}</span>
      {f && (
        <span className="flair" role="img" aria-label={`, ${f.label}`}>
          {' '}
          {f.symbol}
        </span>
      )}
      {showLevel && level && <span className="level-tag">, {level.name}</span>}
    </>
  );
}
