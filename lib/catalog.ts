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

// Sound packs. Balloon Party is free and built in; the rest are recorded files in public/sounds/<key>/.
// Packs stay out of the shop until at least two paid packs are ready (flip SHOW_SOUND_PACKS then).
export const SHOW_SOUND_PACKS = false;
export const SOUND_PACKS: Record<string, { key: string; name: string; description: string }> = {
  sound_cartoon: { key: 'cartoon', name: 'Cartoon', description: 'Boings, slide whistles and honks.' },
};
