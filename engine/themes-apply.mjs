// Theme Saturdays: swaps Saturday daily words from a start date onward for themed words,
// rotating music, food, radio, animals, sports. Keeps the date and puzzle number.
// Usage: node themes-apply.mjs 2026-12-12
import fs from 'node:fs';
const start = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error('Pass a start date YYYY-MM-DD');
const file = new URL('./out/puzzles.json', import.meta.url);
const daily = JSON.parse(fs.readFileSync(file));
const themes = JSON.parse(fs.readFileSync(new URL('./out/themes.json', import.meta.url)));
const order = ['music', 'food', 'radio', 'animals', 'sports'];
const label = { music: 'Music', food: 'Food', radio: 'Radio', animals: 'Animals', sports: 'Sports' };
const used = new Set(daily.filter((p) => p.puzzle_date < start || p.theme).map((p) => p.word));
let t = 0, changed = 0;
for (const p of daily) {
  if (p.puzzle_date < start || new Date(p.puzzle_date + 'T12:00:00Z').getUTCDay() !== 6 || p.theme) continue;
  let pick = null;
  for (let tries = 0; tries < order.length && !pick; tries++) {
    const theme = order[(t + tries) % order.length];
    pick = themes[theme].find((x) => !used.has(x.word));
    if (pick) t = (t + tries) % order.length;
  }
  if (!pick) break;
  used.add(pick.word);
  Object.assign(p, {
    word: pick.word, definition: pick.definition, part_of_speech: pick.part_of_speech, tier: pick.tier,
    total: pick.total, answers: pick.answers, full_anagrams: pick.full_anagrams, min_length: 4, theme: label[pick.theme],
  });
  t = (t + 1) % order.length;
  changed++;
}
fs.writeFileSync(file, JSON.stringify(daily, null, 1));
console.log('themed Saturdays:', changed);
console.log(daily.filter((p) => p.theme).slice(0, 6).map((p) => `${p.puzzle_date} ${p.theme} ${p.word}`).join('\n'));
