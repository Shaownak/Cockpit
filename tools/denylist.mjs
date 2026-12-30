// Client names that must never reach the bundle, kept as SHA-256 of the lower-case word so the
// names are not readable here. To add one:
//   node -e "console.log(require('crypto').createHash('sha256').update('name').digest('hex'))"
import { createHash } from 'node:crypto';

const WORDS = new Set([
  '1f580bb27589a391d83d35d35ebb2ae6a5d12c3b01326a52f45f16a675e68b10',
  '2c4226255863e2ecd8738db64eae91bafe2e64fbff8dc1bead95cef4f0ac91d4',
  'bd20ff0a0588e3d3ff04e87afdaf96fb443d3173a874864e9fe5dc646c1c6bff',
  '58b4537b616e657203a685e86b79ab85c981615d4c0ad243608f457cbbe0de34',
  '9211da2bdb79a1bf369af43968fb152c553345fe409cd7e4bc5c43f9003d6ded',
  '234965409e3e1169b6f72b7f1291bb6b20bf4db8b8d02c9300bedea3194529bd',
]);
// document codes, matched on their first seven characters (abc-def)
const CODES = new Set(['b76c9422cd915430cb57089b2e53528220d2a231f64a4332e79a094c94fc4309']);
const PLAIN = [/\bBoeing\b/i, /DFD_Specification|Core_Data_Model|drawing_set|module_views/i];

const sha = (s) => createHash('sha256').update(s).digest('hex');

/* the banned names found in the text, whole words only and in any letter case */
export function findBanned(text) {
  const low = text.toLowerCase();
  const words = new Set(low.match(/\w+/g) ?? []);
  const codes = new Set([...low.matchAll(/\b(?=(\w{3}-\w{3}))/g)].map((m) => m[1]));
  return [
    ...[...words].filter((w) => WORDS.has(sha(w))),
    ...[...codes].filter((c) => CODES.has(sha(c))),
    ...PLAIN.filter((re) => re.test(text)).map(String),
  ];
}
