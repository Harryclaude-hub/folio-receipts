// Erzeugt einen neuen Zugangscode und schreibt NUR den Pruefwert nach js/konfig.js.
// Der Code selbst erscheint nur einmal hier im Terminal und wird nirgends gespeichert.
// Aufruf:  node werkzeuge/neuer-code.mjs
// Danach committen und pushen. Alle Geraete muessen den neuen Code eingeben.

import { randomBytes, randomInt, pbkdf2Sync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ZEICHEN = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // ohne 0 O 1 I L
const LAENGE = 12; // 31^12 ist etwa 2^59 Moeglichkeiten
const RUNDEN = 600000;

let code = '';
for (let i = 0; i < LAENGE; i++) code += ZEICHEN[randomInt(ZEICHEN.length)];

const salt = randomBytes(16);
const hash = pbkdf2Sync(code, salt, RUNDEN, 32, 'sha256');

const ziel = join(dirname(fileURLToPath(import.meta.url)), '..', 'js', 'konfig.js');
writeFileSync(
  ziel,
  `// Pruefwert des Zugangscodes (PBKDF2-SHA256). Der Code selbst steht hier nicht.
// Neu erzeugen: node werkzeuge/neuer-code.mjs
export const ZUGANG = {
  salt: '${salt.toString('base64')}',
  runden: ${RUNDEN},
  hash: '${hash.toString('base64')}',
};
`,
);

console.log(`\nNeuer Zugangscode:  ${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}\n`);
console.log('Gespeichert wurde nur der Pruefwert in js/konfig.js.');
