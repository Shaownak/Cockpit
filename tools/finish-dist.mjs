// Renames the single-file build and fails it if a banned name made it into the bundle.
import { readFileSync, renameSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const src = join(dist, 'index.html');
const out = join(dist, 'TradeCorpOS_FlightDeck.html');
if (existsSync(out)) rmSync(out);
renameSync(src, out);

const extra = readdirSync(join(out, '..')).filter((f) => f !== 'TradeCorpOS_FlightDeck.html');
if (extra.length) { console.error('dist must hold one file, found also:', extra.join(', ')); process.exit(1); }

const html = readFileSync(out, 'utf8');
const banned = [/\bCentro(OS)?\b/i, /\bCentro Tex\b/i, /\bEmPulse\b/i, /\bQuickBooks\b/i, /\bSharePoint\b/i, /\bHaque\b/i, /\bCTL-COS/i, /\bBoeing\b/i, /DFD_Specification|Core_Data_Model|drawing_set|module_views/i];
const hits = banned.filter((re) => re.test(html)).map(String);
if (hits.length) { console.error('Deny-list failed:', hits.join(', ')); process.exit(1); }
if (/https?:\/\/(?!www\.w3\.org)[^"'\s)]+\.(js|css|woff2?|png|jpg|json)/i.test(html)) { console.error('Build references a remote asset'); process.exit(1); }
console.log(`dist/TradeCorpOS_FlightDeck.html · ${(html.length / 1024).toFixed(0)} KB · deny-list clean`);
