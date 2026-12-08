// Display details for cosmetic shop items. Prices and ownership live in the database (shop_items).
export const FLAIRS: Record<string, { symbol: string; label: string }> = {
  flair_star: { symbol: '★', label: 'star' },
  flair_crown: { symbol: '♛', label: 'crown' },
  flair_note: { symbol: '♪', label: 'music note' },
  flair_balloon: { symbol: '🎈', label: 'balloon' },
  flair_mic: { symbol: '🎙', label: 'microphone' },
  flair_bolt: { symbol: '⚡', label: 'lightning' },
};

export const THEMES: Record<string, string> = {
  theme_neon: 'Neon Nights',
  theme_pastel: 'Pastel Party',
  theme_glitter: 'Gold Glitter',
  theme_holiday: 'Holiday Lights',
};

export const BADGE_ICON = '🏅';
