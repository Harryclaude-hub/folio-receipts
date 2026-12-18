import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monatDavor, monatsReihe, veraenderung, kennzahlen, anstehend, summeAnstehend, topLaeden, glatteObergrenze, kurzEuro,
} from '../js/auswertung.js';
import { ORDNER_SYMBOLE, ORDNER_FARBEN, istSymbol, istFarbe } from '../js/symbole.js';
import { pruefeKnoten, neuerKnoten, darfKnotenVerschieben, neueRechnung, bereinigeBaum } from '../js/rechnen.js';
import {
  neuerCode, codeNormalisieren, verschluesseln, entschluesseln, istVerschluesselt, CODE_ZEICHEN,
} from '../js/krypto.js';
import { backupBauen, backupLesen } from '../js/export.js';
import { zipBauen } from '../js/zip.js';

const rech = (id, datum, betrag, extra = {}) => ({
  id, ordnerId: null, laden: 'Laden', nummer: '', datum, notiz: '', modus: 'brutto',
  positionen: [{ id: `p${id}`, text: '', satz: 20, betrag, ust: null }], fotoIds: [], rec: null, recOf: null, recK: null, ...extra,
});

// ---------- Symbole ----------

test('Symbole und Farben: jedes Symbol hat Name und Pfad, Pruefung lehnt Unbekanntes ab', () => {
  for (const [key, s] of Object.entries(ORDNER_SYMBOLE)) {
    assert.ok(s.name && s.pfad.startsWith('M'), key);
    assert.ok(!/[^MmLlHhVvCcSsQqTtAaZz0-9.,\s-]/.test(s.pfad), `Zeichen im Pfad von ${key}`);
  }
  assert.ok(Object.keys(ORDNER_SYMBOLE).length >= 20);
  assert.equal(Object.keys(ORDNER_FARBEN).length, 8);
  assert.equal(istSymbol('haus'), true);
  assert.equal(istSymbol('__proto__'), false);
  assert.equal(istSymbol('toString'), false);
  assert.equal(istFarbe('rot'), false);
});

test('Ordner pruefen: Symbol, Farbe, Bild-ID bereinigt', () => {
  const k = pruefeKnoten({ id: 'a1', name: ' Küche ', symbol: 'haus', farbe: 'blau', logoId: 'l-1' });
  assert.deepEqual([k.name, k.symbol, k.farbe, k.logoId], ['Küche', 'haus', 'blau', 'l-1']);
  const k2 = pruefeKnoten({ id: 'a2', name: 'X', symbol: '<script>', farbe: 'neon', logoId: '../x' });
  assert.deepEqual([k2.symbol, k2.farbe, k2.logoId], ['ordner', 'gruen', null]);
  const k3 = neuerKnoten({ name: '  Büro ', symbol: 'nix' });
  assert.equal(k3.name, 'Büro');
  assert.equal(k3.symbol, 'ordner');
});

test('Ordner verschieben: nie in sich selbst oder einen eigenen Unterordner', () => {
  const m = new Map([
    ['a', { id: 'a', parentId: null }], ['b', { id: 'b', parentId: 'a' }], ['c', { id: 'c', parentId: 'b' }], ['d', { id: 'd', parentId: null }],
  ]);
  assert.equal(darfKnotenVerschieben(m, 'a', 'c'), false);
  assert.equal(darfKnotenVerschieben(m, 'a', 'a'), false);
  assert.equal(darfKnotenVerschieben(m, 'b', 'd'), true);
  assert.equal(darfKnotenVerschieben(m, 'c', null), true);
  assert.equal(darfKnotenVerschieben(m, 'x', 'a'), false);
  assert.equal(darfKnotenVerschieben(m, 'a', 'x'), false);
});

test('Baum reparieren: fehlender Elternordner und Kreise kommen nach oben', () => {
  const m = new Map([
    ['a', { id: 'a', parentId: 'weg' }], ['b', { id: 'b', parentId: 'c' }], ['c', { id: 'c', parentId: 'b' }],
    ['d', { id: 'd', parentId: null }], ['e', { id: 'e', parentId: 'd' }],
  ]);
  const geaendert = bereinigeBaum(m);
  assert.equal(m.get('a').parentId, null);
  assert.ok([m.get('b').parentId, m.get('c').parentId].includes(null)); // Kreis aufgebrochen
  assert.equal(m.get('e').parentId, 'd');
  assert.ok(geaendert.length >= 2);
  assert.equal(bereinigeBaum(m).length, 0); // danach ist alles in Ordnung
});

// ---------- Auswertung ----------

test('Monate zurueckrechnen ueber den Jahreswechsel', () => {
  assert.equal(monatDavor('2026-01', 1), '2025-12');
  assert.equal(monatDavor('2026-03', 14), '2025-01');
  assert.equal(monatDavor('2026-10', 0), '2026-10');
});

test('Monatsreihe: 12 Monate, aktueller zuletzt, Zukunft und Altes zaehlen nicht', () => {
  const heute = '2026-10-21';
  const reihe = monatsReihe([
    rech('1', '2026-10-02', 12000), rech('2', '2026-10-20', 6000), rech('3', '2026-09-30', 1200),
    rech('4', '2025-10-15', 999), rech('5', '2025-11-01', 2400), rech('6', '2026-10-25', 5000), // 4 zu alt, 6 Zukunft
  ], heute, 12);
  assert.equal(reihe.length, 12);
  assert.equal(reihe[0].key, '2025-11');
  assert.equal(reihe[11].key, '2026-10');
  assert.equal(reihe[11].brutto, 18000);
  assert.equal(reihe[11].netto, 15000);
  assert.equal(reihe[11].ust, 3000);
  assert.equal(reihe[11].count, 2);
  assert.equal(reihe[10].brutto, 1200);
  assert.equal(reihe[0].brutto, 2400);
  assert.equal(reihe.reduce((a, m) => a + m.count, 0), 4);
});

test('Veraenderung in Prozent', () => {
  assert.equal(veraenderung(150, 100), 50);
  assert.equal(veraenderung(50, 100), -50);
  assert.equal(veraenderung(5, 0), null);
});

test('Kennzahlen: Monat, Vormonat, Durchschnitt ab dem ersten Monat mit Daten', () => {
  const heute = '2026-10-21';
  const k = kennzahlen([rech('1', '2026-08-10', 30000), rech('2', '2026-09-10', 60000), rech('3', '2026-10-10', 90000)], heute);
  assert.equal(k.gesamt.brutto, 180000);
  assert.equal(k.dieserMonat.brutto, 90000);
  assert.equal(k.veraenderungZumVormonat, 50);
  assert.equal(k.schnittProMonat, 60000); // 3 Monate seit August
  assert.equal(kennzahlen([], heute).schnittProMonat, 0);
  assert.equal(kennzahlen([], heute).veraenderungZumVormonat, null);
});

test('Anstehend: Zukunftsdatum und naechste Termine wiederkehrender Rechnungen, nach Datum sortiert', () => {
  const heute = '2026-10-21';
  const miete = rech('m', '2026-07-01', 85000, { laden: 'Vermieter', rec: { every: 'monatlich', bis: null, next: 5 } }); // 5 = Dezember
  const abo = rech('a', '2026-10-15', 999, { laden: 'Abo', rec: { every: 'monatlich', bis: '2026-12-31', next: 2 } }); // 2 = Dezember
  const spaeter = rech('s', '2026-11-05', 5000, { laden: 'Handwerker' });
  const weitWeg = rech('w', '2027-06-01', 100);
  const vorbei = rech('v', '2026-09-01', 100);
  const l = anstehend([miete, abo, spaeter, weitWeg, vorbei], heute, 90);
  assert.deepEqual(l.map((e) => `${e.datum} ${e.laden}`), [
    '2026-11-05 Handwerker', '2026-12-01 Vermieter', '2026-12-15 Abo', '2027-01-01 Vermieter',
  ]);
  assert.equal(l[0].art, 'geplant');
  assert.equal(l[1].art, 'wiederkehrend');
  assert.equal(summeAnstehend(l, heute, 30), 5000);
  assert.equal(summeAnstehend(l, heute, 60), 5000 + 85000 + 999);
  // Enddatum wird beachtet: Abo endet am 31.12., der Januar-Termin fehlt
  assert.ok(!l.some((e) => e.laden === 'Abo' && e.datum > '2026-12-31'));
});

test('Top-Laeden: Schreibweisen zusammengefasst, leere Namen ignoriert', () => {
  const t = topLaeden([
    rech('1', '2026-01-01', 1000, { laden: 'Hofer' }), rech('2', '2026-01-02', 2000, { laden: ' hofer ' }),
    rech('3', '2026-01-03', 2500, { laden: 'Obi' }), rech('4', '2026-01-04', 9999, { laden: '' }),
  ], 5);
  assert.deepEqual(t.map((x) => [x.laden, x.brutto, x.count]), [['Hofer', 3000, 2], ['Obi', 2500, 1]]);
});

test('Achse: glatte Obergrenze und Kurzschreibweise', () => {
  assert.equal(glatteObergrenze(0), 100);
  assert.equal(glatteObergrenze(7300), 10000);
  assert.equal(glatteObergrenze(1800), 2000);
  assert.equal(glatteObergrenze(2300), 2500);
  assert.equal(glatteObergrenze(4100), 5000);
  assert.equal(kurzEuro(0), '0 €');
  assert.equal(kurzEuro(250), '2,5 €');
  assert.equal(kurzEuro(5000), '50 €');
  assert.equal(kurzEuro(123456), '1,2 Tsd. €');
  assert.equal(kurzEuro(250000), '2,5 Tsd. €');
  assert.equal(kurzEuro(300000000), '3 Mio. €');
});

// ---------- Krypto ----------

test('Code: 16 Zeichen aus dem erlaubten Alphabet, immer neu', () => {
  const a = neuerCode(); const b = neuerCode();
  assert.match(a, /^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/);
  assert.notEqual(a, b);
  for (const z of a.replace(/-/g, '')) assert.ok(CODE_ZEICHEN.includes(z));
  assert.equal(codeNormalisieren(a.toLowerCase().replace(/-/g, ' ')), a.replace(/-/g, ''));
  assert.throws(() => codeNormalisieren(''), /eingeben/);
  assert.throws(() => codeNormalisieren('AAAA-BBBB'), /16 Zeichen/);
  assert.throws(() => codeNormalisieren('0AAA-AAAA-AAAA-AAAA'), /nicht vor/);
});

test('Code: Verteilung ohne grobe Verzerrung (alle Zeichen kommen vor)', () => {
  const gesehen = new Set();
  for (let i = 0; i < 400; i++) neuerCode().replace(/-/g, '').split('').forEach((z) => gesehen.add(z));
  assert.equal(gesehen.size, CODE_ZEICHEN.length);
});

test('Verschluesseln und Entschluesseln: Rundreise ueber mehrere Stuecke', async () => {
  const klar = new Uint8Array(2.5 * 1024 * 1024 + 123);
  for (let i = 0; i < klar.length; i += 997) klar[i] = (i / 997) & 255;
  const code = neuerCode();
  const zu = await verschluesseln(new Blob([klar]), code);
  assert.equal(await istVerschluesselt(zu), true);
  assert.equal(await istVerschluesselt(new Blob([klar])), false);
  assert.equal(zu.size, 46 + klar.length + 3 * 16); // 3 Stuecke
  const roh = new Uint8Array(await zu.arrayBuffer());
  assert.ok(!Buffer.from(roh).includes(Buffer.from(klar.subarray(0, 1000))), 'Klartext darf nicht erkennbar sein');
  let letzter = 0;
  const wieder = await entschluesseln(zu, code.toLowerCase(), (p) => { letzter = p; });
  assert.equal(letzter, 1);
  assert.deepEqual(new Uint8Array(await wieder.arrayBuffer()), klar);
});

test('Zwei Dateien mit demselben Inhalt und Code sehen verschieden aus (Salz und Nonce)', async () => {
  const code = neuerCode();
  const a = new Uint8Array(await (await verschluesseln(new Blob(['gleich']), code)).arrayBuffer());
  const b = new Uint8Array(await (await verschluesseln(new Blob(['gleich']), code)).arrayBuffer());
  assert.notDeepEqual(a.subarray(14, 42), b.subarray(14, 42));
  assert.notDeepEqual(a.subarray(46), b.subarray(46));
});

test('Falscher Code, Veraenderung, Abschneiden, Umsortieren und Anhaengen scheitern alle mit derselben Meldung', async () => {
  const klar = new Uint8Array(2.2 * 1024 * 1024).map((_, i) => i & 255);
  const code = neuerCode();
  const zu = new Uint8Array(await (await verschluesseln(new Blob([klar]), code)).arrayBuffer());
  const MELDUNG = /Code stimmt nicht oder die Datei ist beschädigt/;
  const pruefe = (bytes, c = code) => assert.rejects(() => entschluesseln(new Blob([bytes]), c), MELDUNG);

  await pruefe(zu, neuerCode());                       // falscher Code
  const flip = zu.slice(); flip[46 + 5000] ^= 1;       await pruefe(flip);   // ein Bit im Inhalt
  const kopf = zu.slice(); kopf[20] ^= 1;              await pruefe(kopf);   // Salz im Kopf
  await pruefe(zu.slice(0, zu.length - 1));            // letztes Byte fehlt
  const stueck = 1024 * 1024 + 16;
  await pruefe(zu.slice(0, 46 + stueck));              // nur das erste Stueck (an der Grenze abgeschnitten)
  await pruefe(zu.slice(0, 46 + 2 * stueck));          // letztes Stueck weggelassen
  const umsortiert = new Uint8Array(zu.length);
  umsortiert.set(zu.subarray(0, 46));
  umsortiert.set(zu.subarray(46 + stueck, 46 + 2 * stueck), 46);
  umsortiert.set(zu.subarray(46, 46 + stueck), 46 + stueck);
  umsortiert.set(zu.subarray(46 + 2 * stueck), 46 + 2 * stueck);
  await pruefe(umsortiert);                            // Stuecke vertauscht
  const angehaengt = new Uint8Array(zu.length + stueck); angehaengt.set(zu); angehaengt.set(zu.subarray(46, 46 + stueck), zu.length);
  await pruefe(angehaengt);                            // Stueck angehaengt
});

test('Schutz vor Rechenbomben im Kopf: absurde Rundenzahl wird abgelehnt, bevor gerechnet wird', async () => {
  const zu = new Uint8Array(await (await verschluesseln(new Blob(['x']), neuerCode())).arrayBuffer());
  const v = new DataView(zu.buffer);
  v.setUint32(10, 0xffffffff);
  const t0 = Date.now();
  await assert.rejects(() => entschluesseln(new Blob([zu]), 'AAAA-AAAA-AAAA-AAAA'), /beschädigt/);
  assert.ok(Date.now() - t0 < 1500);
  v.setUint32(10, 600000); v.setUint32(42, 1);
  await assert.rejects(() => entschluesseln(new Blob([zu]), 'AAAA-AAAA-AAAA-AAAA'), /beschädigt/);
});

test('Keine verschluesselte Datei: klare Meldung', async () => {
  await assert.rejects(() => entschluesseln(new Blob(['PK\u0003\u0004 normale zip-datei, nur laenger als der kopf, damit es lang genug ist']), 'AAAA-AAAA-AAAA-AAAA'), /keine verschlüsselte/);
});

// ---------- Backup mit Ordner-Bildern ----------

test('Backup: Ordner-Bilder werden mitgesichert und wieder gefunden', async () => {
  const knoten = new Map([['p', { id: 'p', name: 'Haus', parentId: null, symbol: 'haus', farbe: 'blau', logoId: 'logo-1', erstellt: 1 }]]);
  const r = { ...neueRechnung('p'), id: 'r1', fotoIds: ['f1'] };
  const bilder = { 'logo-1': new Blob([new Uint8Array([0xff, 0xd8, 1, 0xff, 0xd9])]), f1: new Blob([new Uint8Array([0xff, 0xd8, 2, 0xff, 0xd9])]) };
  const zip = await backupBauen({ knoten, rechnungen: new Map([['r1', r]]), holeFotoBlob: async (id) => bilder[id] });
  const zurueck = await backupLesen(zip);
  assert.deepEqual(zurueck.fotos.map((f) => f.id).sort(), ['f1', 'logo-1']);
  assert.equal(zurueck.knoten[0].symbol, 'haus');
  assert.equal(zurueck.knoten[0].farbe, 'blau');
  assert.equal(zurueck.knoten[0].logoId, 'logo-1');
  // verschluesselt und wieder entschluesselt, danach lesbar
  const code = neuerCode();
  const zu = await verschluesseln(zip, code);
  const auf = await entschluesseln(zu, code);
  assert.equal((await backupLesen(auf)).rechnungen.length, 1);
  assert.ok((await zipBauen([{ name: 'a', daten: 'b' }])).size > 0);
});
