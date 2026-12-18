// Exporte: PDF-Auswertung (mit Steuersaetzen, optional mit Belegfotos), CSV fuer Excel, ZIP-Backup.

import { Pdf, passend } from './pdf.js';
import { zipBauen, zipLesen } from './zip.js';
import {
  baumSummen, formatZahl, formatEuro, formatSatz, datumAnzeigen, heuteIso,
  nachkommenIds, pfadNamen, saetzeSortiert, leereSumme, addSumme, rechnungSummen,
  pruefeRechnung, pruefeKnoten, WIEDERHOLUNGEN,
} from './rechnen.js';

const TINTE = [0.11, 0.1, 0.08];
const LEISE = [0.4, 0.37, 0.31];
const GRUEN = [0.11, 0.35, 0.27];
const RAND = [0.78, 0.74, 0.66];

export function dateiName(teil) {
  return String(teil || 'alles').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'alles';
}

function inBereich(knoten, rechnungen, bereichId) {
  const ids = bereichId ? nachkommenIds(knoten, bereichId) : null;
  return [...rechnungen.values()].filter((r) => !ids || ids.has(r.ordnerId));
}

function pfadText(knoten, id) {
  const n = pfadNamen(knoten, id);
  return n.length ? n.join(' / ') : 'Ohne Ordner';
}

function jpegGroesse(bytes) {
  // liest Breite und Hoehe aus dem JPEG-Kopf
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const m = bytes[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: (bytes[i + 5] << 8) | bytes[i + 6], b: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  return null;
}

// ---------- PDF ----------

export async function berichtPdf({ knoten, rechnungen, bereichId, mitFotos, holeFoto, appName = 'Folio' }) {
  const liste = inBereich(knoten, rechnungen, bereichId);
  const bereichName = bereichId ? pfadText(knoten, bereichId) : 'Alle Belege';
  const { gesamt, nach } = baumSummen(knoten, liste);
  const pdf = new Pdf();
  const L = 40; const R = pdf.breite - 40; const UNTEN = pdf.hoehe - 54;
  let y = 0;

  const seite = () => { pdf.neueSeite(); y = 56; };
  const platz = (h) => { if (y + h > UNTEN) seite(); };
  seite();

  pdf.text('Auswertung', L, y + 14, { groesse: 20, fett: true });
  y += 22;
  pdf.text(passend(bereichName, R - L, 12), L, y + 12, { groesse: 12, farbe: GRUEN, fett: true });
  y += 18;
  pdf.text(`Stand ${datumAnzeigen(heuteIso())}   ·   ${liste.length} Rechnung${liste.length === 1 ? '' : 'en'}   ·   Beträge in Euro`, L, y + 9, { groesse: 9, farbe: LEISE });
  y += 26;

  // Gesamtsumme
  pdf.linie(L, y, R, y, { staerke: 1.2, farbe: TINTE });
  y += 20;
  pdf.text('Brutto gesamt', L, y, { groesse: 11, fett: true });
  pdf.text(formatEuro(gesamt.brutto), R, y, { groesse: 16, fett: true, ausrichtung: 'rechts' });
  y += 17;
  pdf.text('davon Netto', L, y, { groesse: 10, farbe: LEISE });
  pdf.text(formatEuro(gesamt.netto), R, y, { groesse: 10, ausrichtung: 'rechts' });
  y += 14;
  pdf.text('davon Umsatzsteuer', L, y, { groesse: 10, farbe: LEISE });
  pdf.text(formatEuro(gesamt.ust), R, y, { groesse: 10, ausrichtung: 'rechts' });
  y += 10;
  pdf.linie(L, y, R, y, { staerke: 0.5, farbe: TINTE });
  pdf.linie(L, y + 2, R, y + 2, { staerke: 0.5, farbe: TINTE });
  y += 28;

  // Nach Steuersatz
  const SK = { satz: L, netto: L + 250, ust: L + 380, brutto: R };
  pdf.text('Nach Steuersatz', L, y, { groesse: 12, fett: true });
  y += 16;
  pdf.text('Steuersatz', SK.satz, y, { groesse: 9, fett: true, farbe: LEISE });
  pdf.text('Netto', SK.netto, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
  pdf.text('Umsatzsteuer', SK.ust, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
  pdf.text('Brutto', SK.brutto, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
  y += 5;
  pdf.linie(L, y, R, y, { farbe: RAND });
  y += 13;
  for (const [satz, w] of saetzeSortiert(gesamt)) {
    platz(16);
    pdf.text(formatSatz(satz), SK.satz, y, { groesse: 10 });
    pdf.text(formatZahl(w.netto), SK.netto, y, { groesse: 10, ausrichtung: 'rechts' });
    pdf.text(formatZahl(w.ust), SK.ust, y, { groesse: 10, ausrichtung: 'rechts' });
    pdf.text(formatZahl(w.brutto), SK.brutto, y, { groesse: 10, ausrichtung: 'rechts' });
    y += 15;
  }
  pdf.linie(L, y - 6, R, y - 6, { farbe: RAND });
  pdf.text('Summe', SK.satz, y + 5, { groesse: 10, fett: true });
  pdf.text(formatZahl(gesamt.netto), SK.netto, y + 5, { groesse: 10, fett: true, ausrichtung: 'rechts' });
  pdf.text(formatZahl(gesamt.ust), SK.ust, y + 5, { groesse: 10, fett: true, ausrichtung: 'rechts' });
  pdf.text(formatZahl(gesamt.brutto), SK.brutto, y + 5, { groesse: 10, fett: true, ausrichtung: 'rechts' });
  y += 34;

  // Nach Ordnern (nur wenn es Unterordner gibt)
  const unter = [];
  const sammle = (parentId, tiefe) => {
    const kinder = [...knoten.values()].filter((k) => (k.parentId || null) === parentId).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    for (const k of kinder) {
      const s = nach.get(k.id);
      if (s && s.count > 0) { unter.push({ k, tiefe, s }); sammle(k.id, tiefe + 1); }
    }
  };
  sammle(bereichId || null, 0);
  if (unter.length) {
    platz(60);
    pdf.text(bereichId ? 'Nach Unterordnern' : 'Nach Projekten und Ordnern', L, y, { groesse: 12, fett: true });
    y += 16;
    const OK = { anz: L + 275, netto: L + 360, ust: L + 440, brutto: R };
    pdf.text('Name', L, y, { groesse: 9, fett: true, farbe: LEISE });
    pdf.text('Anzahl', OK.anz, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
    pdf.text('Netto', OK.netto, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
    pdf.text('USt', OK.ust, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
    pdf.text('Brutto', OK.brutto, y, { groesse: 9, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
    y += 5;
    pdf.linie(L, y, R, y, { farbe: RAND });
    y += 13;
    for (const { k, tiefe, s } of unter) {
      platz(16);
      const einzug = tiefe * 12;
      pdf.text(passend(k.name, 270 - einzug, 10, tiefe === 0), L + einzug, y, { groesse: 10, fett: tiefe === 0 });
      pdf.text(String(s.count), OK.anz, y, { groesse: 10, ausrichtung: 'rechts' });
      pdf.text(formatZahl(s.netto), OK.netto, y, { groesse: 10, ausrichtung: 'rechts' });
      pdf.text(formatZahl(s.ust), OK.ust, y, { groesse: 10, ausrichtung: 'rechts' });
      pdf.text(formatZahl(s.brutto), OK.brutto, y, { groesse: 10, fett: tiefe === 0, ausrichtung: 'rechts' });
      y += 15;
    }
    y += 14;
  }

  // Rechnungen, nach Ordner gruppiert
  if (liste.length) {
    const gruppen = new Map();
    for (const r of liste) {
      const key = r.ordnerId && knoten.has(r.ordnerId) ? r.ordnerId : '';
      if (!gruppen.has(key)) gruppen.set(key, []);
      gruppen.get(key).push(r);
    }
    const reihenfolge = [...gruppen.keys()].sort((a, b) => pfadText(knoten, a).localeCompare(pfadText(knoten, b), 'de'));
    const C = { datum: L, laden: L + 56, nr: L + 218, netto: L + 360, ust: L + 440, brutto: R };
    const spaltenkopf = () => {
      pdf.text('Datum', C.datum, y, { groesse: 8.5, fett: true, farbe: LEISE });
      pdf.text('Laden', C.laden, y, { groesse: 8.5, fett: true, farbe: LEISE });
      pdf.text('Rechnungsnr.', C.nr, y, { groesse: 8.5, fett: true, farbe: LEISE });
      pdf.text('Netto', C.netto, y, { groesse: 8.5, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
      pdf.text('USt', C.ust, y, { groesse: 8.5, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
      pdf.text('Brutto', C.brutto, y, { groesse: 8.5, fett: true, farbe: LEISE, ausrichtung: 'rechts' });
      y += 5;
      pdf.linie(L, y, R, y, { farbe: RAND });
      y += 12;
    };
    platz(80);
    pdf.text('Alle Rechnungen', L, y, { groesse: 12, fett: true });
    y += 18;
    for (const key of reihenfolge) {
      const rs = gruppen.get(key).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
      platz(70);
      pdf.flaeche(L, y - 10, R - L, 16, [0.93, 0.91, 0.86]);
      pdf.text(passend(pfadText(knoten, key), R - L - 10, 10, true), L + 5, y + 1, { groesse: 10, fett: true });
      y += 20;
      spaltenkopf();
      const teil = leereSumme();
      for (const r of rs) {
        const s = rechnungSummen(r);
        addSumme(teil, s);
        const saetze = saetzeSortiert(s);
        platz(16 + saetze.length * 11 + (r.notiz ? 11 : 0));
        pdf.text(datumAnzeigen(r.datum), C.datum, y, { groesse: 9 });
        pdf.text(passend(r.laden || '(ohne Laden)', C.nr - C.laden - 8, 9), C.laden, y, { groesse: 9 });
        pdf.text(passend(r.nummer, C.netto - C.nr - 50, 9), C.nr, y, { groesse: 9 });
        pdf.text(formatZahl(s.netto), C.netto, y, { groesse: 9, ausrichtung: 'rechts' });
        pdf.text(formatZahl(s.ust), C.ust, y, { groesse: 9, ausrichtung: 'rechts' });
        pdf.text(formatZahl(s.brutto), C.brutto, y, { groesse: 9, fett: true, ausrichtung: 'rechts' });
        y += 11;
        {
          for (const [satz, w] of saetze) {
            pdf.text(`davon ${formatSatz(satz)}`, C.laden, y, { groesse: 8, farbe: LEISE });
            pdf.text(formatZahl(w.netto), C.netto, y, { groesse: 8, farbe: LEISE, ausrichtung: 'rechts' });
            pdf.text(formatZahl(w.ust), C.ust, y, { groesse: 8, farbe: LEISE, ausrichtung: 'rechts' });
            pdf.text(formatZahl(w.brutto), C.brutto, y, { groesse: 8, farbe: LEISE, ausrichtung: 'rechts' });
            y += 10;
          }
        }
        if (r.notiz) {
          pdf.text(passend(r.notiz.replace(/\s+/g, ' '), R - C.laden, 8), C.laden, y, { groesse: 8, farbe: LEISE });
          y += 10;
        }
        y += 4;
      }
      platz(20);
      pdf.linie(L, y - 4, R, y - 4, { farbe: RAND });
      pdf.text(`Summe (${teil.count})`, C.laden, y + 7, { groesse: 9, fett: true });
      pdf.text(formatZahl(teil.netto), C.netto, y + 7, { groesse: 9, fett: true, ausrichtung: 'rechts' });
      pdf.text(formatZahl(teil.ust), C.ust, y + 7, { groesse: 9, fett: true, ausrichtung: 'rechts' });
      pdf.text(formatZahl(teil.brutto), C.brutto, y + 7, { groesse: 9, fett: true, ausrichtung: 'rechts' });
      y += 26;
    }
  }

  // Belegfotos, eine Seite je Foto
  if (mitFotos) {
    const mitBild = liste.filter((r) => r.fotoIds.length).sort((a, b) => (a.datum < b.datum ? -1 : 1));
    for (const r of mitBild) {
      for (let i = 0; i < r.fotoIds.length; i++) {
        const bytes = await holeFoto(r.fotoIds[i]);
        if (!bytes) continue;
        const g = jpegGroesse(bytes);
        if (!g) continue;
        seite();
        const s = rechnungSummen(r);
        pdf.text(passend(`${r.laden || '(ohne Laden)'}${r.nummer ? `   Nr. ${r.nummer}` : ''}`, R - L, 12, true), L, y + 4, { groesse: 12, fett: true });
        y += 18;
        pdf.text(`${datumAnzeigen(r.datum)}   ·   ${passend(pfadText(knoten, r.ordnerId), 260, 9)}   ·   ${formatEuro(s.brutto)} brutto   ·   Foto ${i + 1} von ${r.fotoIds.length}`, L, y + 3, { groesse: 9, farbe: LEISE });
        y += 16;
        const maxB = R - L; const maxH = UNTEN - y;
        const f = Math.min(maxB / g.b, maxH / g.h);
        pdf.bild(bytes, g.b, g.h, L, y, g.b * f, g.h * f);
      }
    }
  }

  return pdf.bauen((nr, anzahl) => {
    pdf.linie(L, pdf.hoehe - 40, R, pdf.hoehe - 40, { farbe: RAND });
    pdf.text(appName, L, pdf.hoehe - 27, { groesse: 8, farbe: LEISE });
    pdf.text(`Seite ${nr} von ${anzahl}`, R, pdf.hoehe - 27, { groesse: 8, farbe: LEISE, ausrichtung: 'rechts' });
  });
}

// ---------- CSV (Excel, Semikolon, UTF-8 mit BOM) ----------

const csvFeld = (v) => {
  const t = String(v ?? '');
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
// Schutz vor Formeln in Excel: Freitext, der mit = + - @ beginnt, bekommt ein Hochkomma davor. Zahlen bleiben unberuehrt.
const sicher = (v) => {
  const t = String(v ?? '');
  return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
};

export function berichtCsv({ knoten, rechnungen, bereichId }) {
  const liste = inBereich(knoten, rechnungen, bereichId).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  const zeilen = [['Datum', 'Laden', 'Rechnungsnummer', 'Ordner', 'Steuersatz %', 'Netto', 'Umsatzsteuer', 'Brutto', 'Notiz', 'Fotos', 'Wiederkehrend']];
  for (const r of liste) {
    const s = rechnungSummen(r);
    const saetze = saetzeSortiert(s);
    const wdh = r.rec ? WIEDERHOLUNGEN[r.rec.every] : r.recOf ? 'automatisch angelegt' : '';
    const kopf = [datumAnzeigen(r.datum), sicher(r.laden), sicher(r.nummer), sicher(pfadText(knoten, r.ordnerId))];
    const fuss = [sicher(r.notiz.replace(/\s+/g, ' ')), r.fotoIds.length, wdh];
    if (!saetze.length) zeilen.push([...kopf, '', '0,00', '0,00', '0,00', ...fuss]);
    for (const [satz, w] of saetze) zeilen.push([...kopf, String(satz).replace('.', ','), formatZahl(w.netto), formatZahl(w.ust), formatZahl(w.brutto), ...fuss]);
  }
  const text = zeilen.map((z) => z.map(csvFeld).join(';')).join('\r\n');
  return new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
}

// ---------- Backup (ZIP) ----------

const LIESMICH = `Folio Sicherung
====================
daten.json  : alle Projekte, Ordner und Rechnungen
fotos/      : die Belegfotos und Ordner-Bilder (JPEG), Name = Nummer

Einspielen: im Folio Menue, "Sicherung einspielen".
Die Datei nicht umbenennen oder neu packen, sonst findet das Folio die Fotos nicht.
`;

export async function backupBauen({ knoten, rechnungen, holeFotoBlob }) {
  const fotoIds = new Set();
  for (const r of rechnungen.values()) r.fotoIds.forEach((f) => fotoIds.add(f));
  for (const k of knoten.values()) if (k.logoId) fotoIds.add(k.logoId); // Ordner-Bilder gehoeren dazu
  const daten = {
    app: 'folio',
    version: 1,
    erstellt: new Date().toISOString(),
    knoten: [...knoten.values()],
    rechnungen: [...rechnungen.values()],
  };
  const eintraege = [
    { name: 'LIESMICH.txt', daten: LIESMICH },
    { name: 'daten.json', daten: JSON.stringify(daten) },
  ];
  for (const id of fotoIds) {
    const blob = await holeFotoBlob(id);
    if (blob) eintraege.push({ name: `fotos/${id}.jpg`, daten: blob });
  }
  return zipBauen(eintraege);
}

/**
 * Liest ein Backup und gibt geprueftes Material zurueck.
 * { knoten: [...], rechnungen: [...], fotos: [{ id, bytes }] }  (Belegfotos und Ordner-Bilder, nur was gebraucht wird)
 */
export async function backupLesen(datei) {
  const karte = await zipLesen(datei);
  const lese = karte.get('daten.json');
  if (!lese) throw new Error('Das ist keine Folio-Sicherung (daten.json fehlt).');
  const roh = await lese();
  if (roh.length > 60 * 1024 * 1024) throw new Error('Die Sicherung ist unplausibel gross.');
  let daten;
  try { daten = JSON.parse(new TextDecoder().decode(roh)); } catch { throw new Error('daten.json ist nicht lesbar.'); }
  if (!daten || daten.app !== 'folio') throw new Error('Das ist keine Folio-Sicherung.');
  const knoten = (Array.isArray(daten.knoten) ? daten.knoten : []).slice(0, 20000).map(pruefeKnoten).filter(Boolean);
  const rechnungen = (Array.isArray(daten.rechnungen) ? daten.rechnungen : []).slice(0, 100000).map(pruefeRechnung).filter(Boolean);
  const fotoIds = new Set();
  rechnungen.forEach((r) => r.fotoIds.forEach((f) => fotoIds.add(f)));
  knoten.forEach((k) => { if (k.logoId) fotoIds.add(k.logoId); });
  const fotos = [];
  for (const id of fotoIds) {
    const f = karte.get(`fotos/${id}.jpg`);
    if (f) fotos.push({ id, bytes: await f() });
  }
  return { knoten, rechnungen, fotos };
}
