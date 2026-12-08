// Data for the expansion modes.
// Usage: node extras.mjs
//   out/defs.json      every accepted word -> "pos. definition" (Word Book)
//   out/dict-size.json how many answers the dictionary holds (Word Book percentage)
//   out/marathon.json  one long word per week for the Weekly Marathon
//   out/themes.json    themed Saturday puzzles (music, food, radio, animals, sports)
import fs from 'node:fs';
import { DICT, DICTIONARY_VERSION, define, findAnswers, mulberry32, shuffle, BLOCK } from './build.mjs';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`./out/${f}`, import.meta.url)));
const out = (f, v) => fs.writeFileSync(new URL(`./out/${f}`, import.meta.url), JSON.stringify(v));
const sortW = (list) => list.map((a) => a.w).sort((x, y) => x.length - y.length || x.localeCompare(y));

// ---------- Word Book definitions ----------
const defs = {};
for (const w of DICT.keys()) {
  const d = define(w);
  if (d) defs[w] = `${d.pos}. ${d.definition}`;
}
out('defs.json', defs);
out('dict-size.json', { words: DICT.size, version: DICTIONARY_VERSION });
console.log('defs', Object.keys(defs).length, 'of', DICT.size);

// ---------- Weekly Marathon: 10 to 12 letters, lots of answers ----------
const used = new Set([...read('puzzles.json'), ...read('bonus.json')].map((p) => p.word));
const longWords = [];
for (const [w, t] of DICT) {
  if (t > 35 || w.length < 10 || w.length > 12 || used.has(w)) continue;
  if (/s$/.test(w) && !/ss$/.test(w)) continue;
  const d = define(w);
  if (!d) continue;
  const answers = findAnswers(w, 4);
  if (answers.length < 80 || answers.length > 260) continue;
  longWords.push({
    word: w, definition: d.definition, part_of_speech: d.pos, total: answers.length,
    answers: sortW(answers), full_anagrams: answers.filter((a) => a.w.length === w.length).map((a) => a.w),
    dictionary_version: DICTIONARY_VERSION,
  });
}
const marathon = shuffle(longWords, mulberry32(52)).slice(0, 120);
out('marathon.json', marathon);
console.log('marathon pool', longWords.length, 'kept', marathon.length);

// ---------- Theme Saturdays ----------
const THEMES = {
  music: 'guitar drummer singer pianist trumpet concert melody harmony chorus rhythm lyrics ballad anthem orchestra violin cellist banjo record playlist rapper rocker jazzman symphony soprano baritone tempo encore musical keyboard speaker amplifier headphones album verses',
  food: 'pancake waffles noodles spaghetti sandwich biscuit cheddar pickles tomato potato carrots lettuce oatmeal cookies brownie pretzel popcorn burrito chicken sausage dessert pudding custard pastries muffin cupcake omelet salmon shrimp lobster mustard ketchup gravy dumpling',
  radio: 'station antenna airwaves listener caller request jingle podcast program frequency dialing static signal broadcast airtime anchor reporter weather traffic morning midnight studio console headset microphone countdown dedication contest giveaway network',
  animals: 'elephant giraffe leopard panther gorilla dolphin penguin octopus kangaroo squirrel rabbit hamster turtle tortoise lobster pelican sparrow eagle falcon buffalo raccoon beaver badger reindeer donkey monkey parrot ostrich flamingo hedgehog chipmunk walrus',
  sports: 'baseball football hockey soccer tennis bowling golfer pitcher catcher quarterback goalie referee umpire stadium trophy champion marathon sprinter swimmer diving archery boxing wrestler skating skiing surfing cycling volleyball basketball dugout infield outfield',
};
const themed = {};
for (const [theme, list] of Object.entries(THEMES)) {
  themed[theme] = [];
  for (const w of new Set(list.split(/\s+/))) {
    if (!DICT.has(w) || BLOCK.has(w) || used.has(w) || w.length < 6 || w.length > 11) continue;
    const answers = findAnswers(w, 4);
    if (answers.length < 15 || answers.length > 100) continue;
    const d = define(w);
    if (!d) continue;
    const tier = answers.length <= 30 ? 'easy' : answers.length <= 60 ? 'medium' : 'hard';
    themed[theme].push({
      word: w, definition: d.definition, part_of_speech: d.pos, tier, total: answers.length,
      answers: sortW(answers), full_anagrams: answers.filter((a) => a.w.length === w.length).map((a) => a.w),
      dictionary_version: DICTIONARY_VERSION, theme,
    });
  }
  shuffle(themed[theme], mulberry32(theme.length * 31));
}
out('themes.json', themed);
console.log('themes', Object.fromEntries(Object.entries(themed).map(([k, v]) => [k, v.length])));
