// Checks every language table against English: missing/extra keys, track checkpoint counts,
// {placeholders} kept, and that tracks.json has a cp title for every highlight.
// Usage: node tools/i18n_check.mjs
import { STR } from '../src/i18n/index.js';
import fs from 'node:fs';
const tracks = JSON.parse(fs.readFileSync(new URL('../public/data/tracks.json', import.meta.url))).tracks;
const en = STR.en;
let bad = 0;
const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
for (const [code, tab] of Object.entries(STR)) {
  for (const k of Object.keys(en)) {
    if (k === 'tracks') continue;
    if (!(k in tab)) { console.log(`${code}: missing ${k}`); bad++; }
    else if (ph(tab[k]) !== ph(en[k])) { console.log(`${code}: placeholder mismatch ${k}`); bad++; }
  }
  for (const k of Object.keys(tab)) if (!(k in en)) { console.log(`${code}: extra ${k}`); bad++; }
  for (const tr of tracks) {
    const tt = tab.tracks?.[tr.id];
    if (!tt) { console.log(`${code}: missing track ${tr.id}`); bad++; continue; }
    for (const f of ['tag', 'name', 'zone', 'summary']) if (!tt[f]) { console.log(`${code}: ${tr.id}.${f} missing`); bad++; }
    if ((tt.cp || []).length !== tr.highlights.length) { console.log(`${code}: ${tr.id} cp count ${tt.cp?.length} != ${tr.highlights.length}`); bad++; }
  }
}
console.log(bad ? `FAIL (${bad} problems)` : `PASS · ${Object.keys(STR).length} languages · ${Object.keys(en).length - 1} keys + ${tracks.length} tracks`);
process.exit(bad ? 1 : 0);
