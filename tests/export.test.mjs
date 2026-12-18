import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { zipBauen, zipLesen, crc32 } from '../js/zip.js';
import { Pdf, textBreite, winAnsi, passend } from '../js/pdf.js';
import { berichtPdf, berichtCsv, backupBauen, backupLesen } from '../js/export.js';
import { neueRechnung } from '../js/rechnen.js';

const ZIEL = process.env.BELEG_TESTAUSGABE; // optional: PDF/CSV zur Sichtpruefung ablegen

test('CRC32 stimmt mit dem bekannten Wert ueberein', () => {
  const c = (crc32(new TextEncoder().encode('123456789')) ^ 0xffffffff) >>> 0;
  assert.equal(c, 0xcbf43926);
});

test('ZIP: schreiben und wieder lesen, Umlaute im Namen, Blob-Inhalt', async () => {
  const foto = new Blob([new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9])]);
  const zip = await zipBauen([
    { name: 'daten.json', daten: '{"a":"Ärger €"}' },
    { name: 'fotos/äö.jpg', daten: foto },
  ]);
  const karte = await zipLesen(zip);
  assert.deepEqual([...karte.keys()].sort(), ['daten.json', 'fotos/äö.jpg']);
  assert.equal(new TextDecoder().decode(await karte.get('daten.json')()), '{"a":"Ärger €"}');
  assert.deepEqual([...(await karte.get('fotos/äö.jpg')())], [0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
});

test('ZIP: Muell wird abgelehnt', async () => {
  await assert.rejects(() => zipLesen(new Blob(['das ist kein zip, nur Text, viel zu kurz? nein, lang genug'])));
});

test('WinAnsi und Textbreite', () => {
  assert.deepEqual(winAnsi('aÄ€'), [0x61, 0xc4, 0x80]);
  assert.deepEqual(winAnsi('日'), [0x3f]);
  assert.ok(Math.abs(textBreite("Hello", 10) - 22.78) < 0.01); // Helvetica: H722 e556 l222 l222 o556
  assert.ok(passend('Ein sehr langer Name fuer einen Laden', 60, 10).endsWith('…'));
});

function pruefePdf(blob) {
  return blob.arrayBuffer().then((ab) => {
    const bytes = new Uint8Array(ab);
    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
    const sx = Number(/startxref\n(\d+)/.exec(text)[1]);
    assert.equal(text.slice(sx, sx + 4), 'xref');
    // jeder Eintrag der xref-Tabelle zeigt auf "<n> 0 obj"
    const tab = text.slice(sx).split('\n').slice(3);
    let n = 1;
    for (const zeile of tab) {
      const m = /^(\d{10}) 00000 n $/.exec(zeile);
      if (!m) break;
      assert.equal(text.slice(Number(m[1]), Number(m[1]) + `${n} 0 obj`.length), `${n} 0 obj`);
      n += 1;
    }
    assert.ok(n > 5);
    return { text, anzahlObjekte: n - 1 };
  });
}

function beispielDaten() {
  const knoten = new Map([
    ['p1', { id: 'p1', name: 'Umbau Haus', parentId: null }],
    ['k1', { id: 'k1', name: 'Küche', parentId: 'p1' }],
    ['p2', { id: 'p2', name: 'Büro', parentId: null }],
  ]);
  const rechnungen = new Map();
  const add = (o) => { const r = { ...neueRechnung(o.ordnerId), ...o }; rechnungen.set(r.id, r); return r; };
  add({ id: 'r1', ordnerId: 'k1', laden: 'Hornbach Salzburg', nummer: 'RE-2026-0815', datum: '2026-09-03', positionen: [{ id: 'a', text: '', satz: 20, betrag: 12990, ust: null }, { id: 'b', text: '', satz: 10, betrag: 3300, ust: null }], fotoIds: ['f1'], notiz: 'Fliesen und Fugenmasse; Garantie 2 Jahre' });
  add({ id: 'r2', ordnerId: 'k1', laden: 'Obi', nummer: '77', datum: '2026-09-10', positionen: [{ id: 'c', text: '', satz: 19, betrag: 4999, ust: null }] });
  add({ id: 'r3', ordnerId: 'p2', laden: 'Müller & Söhne "Papier"', nummer: '=A1', datum: '2026-10-01', positionen: [{ id: 'd', text: '', satz: 20, betrag: 1500, ust: null }] });
  add({ id: 'r4', ordnerId: null, laden: 'Tankstelle', nummer: '', datum: '2026-10-02', positionen: [{ id: 'e', text: '', satz: 20, betrag: -500, ust: null }] });
  return { knoten, rechnungen };
}

test('PDF-Bericht: gueltige Struktur, mit und ohne Fotos', async () => {
  const { knoten, rechnungen } = beispielDaten();
  const jpeg = existsSync(process.env.BELEG_JPEG || '') ? new Uint8Array(readFileSync(process.env.BELEG_JPEG)) : null;
  const ohne = await berichtPdf({ knoten, rechnungen, bereichId: null, mitFotos: false, holeFoto: async () => null });
  await pruefePdf(ohne);
  const teil = await berichtPdf({ knoten, rechnungen, bereichId: 'p1', mitFotos: false, holeFoto: async () => null });
  await pruefePdf(teil);
  if (jpeg) {
    const mit = await berichtPdf({ knoten, rechnungen, bereichId: null, mitFotos: true, holeFoto: async () => jpeg });
    const { text } = await pruefePdf(mit);
    assert.ok(text.includes('/DCTDecode'));
    if (ZIEL) writeFileSync(`${ZIEL}/bericht-mit-fotos.pdf`, Buffer.from(await mit.arrayBuffer()));
  }
  if (ZIEL) {
    writeFileSync(`${ZIEL}/bericht-alle.pdf`, Buffer.from(await ohne.arrayBuffer()));
    writeFileSync(`${ZIEL}/bericht-umbau.pdf`, Buffer.from(await teil.arrayBuffer()));
  }
});

test('PDF: viele Rechnungen brechen sauber auf mehrere Seiten um', async () => {
  const knoten = new Map([['p', { id: 'p', name: 'Viel', parentId: null }]]);
  const rechnungen = new Map();
  for (let i = 0; i < 120; i++) {
    const r = neueRechnung('p');
    r.laden = `Laden ${i}`; r.datum = '2026-05-01';
    r.positionen = [{ id: `x${i}`, text: '', satz: i % 2 ? 20 : 10, betrag: 1000 + i, ust: null }, { id: `y${i}`, text: '', satz: 0, betrag: 100, ust: null }];
    rechnungen.set(r.id, r);
  }
  const pdf = await berichtPdf({ knoten, rechnungen, bereichId: 'p', mitFotos: false, holeFoto: async () => null });
  const { text } = await pruefePdf(pdf);
  const seiten = Number(/\/Count (\d+)/.exec(text)[1]);
  assert.ok(seiten >= 4, `Seiten: ${seiten}`);
  assert.ok(text.includes('/Count'));
});

test('CSV: Semikolon, deutsche Zahlen, Excel-Formel entschaerft, je Steuersatz eine Zeile', async () => {
  const { knoten, rechnungen } = beispielDaten();
  const blob = berichtCsv({ knoten, rechnungen, bereichId: null });
  const text = Buffer.from(await blob.arrayBuffer()).toString('utf8');
  assert.ok(text.startsWith('﻿Datum;Laden;'));
  const zeilen = text.trim().split('\r\n');
  assert.equal(zeilen.length, 1 + 2 + 1 + 1 + 1); // r1 hat zwei Saetze
  assert.ok(zeilen.some((z) => z.includes(';20;108,25;21,65;129,90;')), 'Satz 20 von r1');
  assert.ok(zeilen.some((z) => z.includes('"Müller & Söhne ""Papier"""')));
  assert.ok(zeilen.some((z) => z.includes(";'=A1;")));
  assert.ok(zeilen.some((z) => z.includes(';-4,17;-0,83;-5,00;')), 'negativer Betrag bleibt Zahl');
  if (ZIEL) writeFileSync(`${ZIEL}/bericht.csv`, Buffer.from(await blob.arrayBuffer()));
});

test('Backup: Rundreise mit Foto, Pruefung greift', async () => {
  const { knoten, rechnungen } = beispielDaten();
  const foto = new Blob([new Uint8Array([0xff, 0xd8, 9, 9, 0xff, 0xd9])]);
  const zip = await backupBauen({ knoten, rechnungen, holeFotoBlob: async (id) => (id === 'f1' ? foto : null) });
  const zurueck = await backupLesen(zip);
  assert.equal(zurueck.knoten.length, 3);
  assert.equal(zurueck.rechnungen.length, 4);
  assert.equal(zurueck.fotos.length, 1);
  assert.equal(zurueck.fotos[0].id, 'f1');
  assert.equal(zurueck.rechnungen.find((r) => r.id === 'r1').positionen[0].betrag, 12990);

  const fremd = await zipBauen([{ name: 'daten.json', daten: '{"app":"anders"}' }]);
  await assert.rejects(() => backupLesen(fremd), /keine Folio/);
  const ohneDaten = await zipBauen([{ name: 'x.txt', daten: 'x' }]);
  await assert.rejects(() => backupLesen(ohneDaten), /daten.json fehlt/);
});
