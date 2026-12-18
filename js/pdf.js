// Kleiner PDF-Schreiber ohne Fremdbibliothek: Text (Helvetica), Linien, Flaechen, JPEG-Bilder.
// Koordinaten: Punkt (pt), Ursprung oben links, y waechst nach unten. A4 hochkant.

const REGULAER = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const FETT = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

const WINANSI = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86],
  [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
  [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95],
  [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

/** Text -> Bytes in WinAnsi (Umlaute, Euro-Zeichen). Unbekanntes wird zum Fragezeichen. */
export function winAnsi(s) {
  const aus = [];
  for (const zeichen of String(s)) {
    const cp = zeichen.codePointAt(0);
    if (cp >= 0x20 && cp <= 0x7e) aus.push(cp);
    else if (cp >= 0xa0 && cp <= 0xff) aus.push(cp);
    else if (WINANSI.has(cp)) aus.push(WINANSI.get(cp));
    else {
      const basis = zeichen.normalize('NFD')[0].codePointAt(0);
      aus.push(basis >= 0x20 && basis <= 0x7e ? basis : 0x3f);
    }
  }
  return aus;
}

function zeichenBreite(zeichen, fett) {
  const cp = zeichen.codePointAt(0);
  const tabelle = fett ? FETT : REGULAER;
  if (cp >= 32 && cp <= 126) return tabelle[cp - 32];
  if (cp === 0xdf) return fett ? 611 : 611; // ss
  if (cp === 0x2014) return 1000;
  if (cp === 0x2026) return 1000;
  if (cp === 0x2022) return 350;
  const basis = zeichen.normalize('NFD')[0].codePointAt(0);
  if (basis >= 32 && basis <= 126) return tabelle[basis - 32];
  return 556;
}

export function textBreite(s, groesse, fett = false) {
  let summe = 0;
  for (const z of String(s)) summe += zeichenBreite(z, fett);
  return (summe / 1000) * groesse;
}

/** Kuerzt Text mit "…" auf die gegebene Breite. */
export function passend(s, breite, groesse, fett = false) {
  s = String(s);
  if (textBreite(s, groesse, fett) <= breite) return s;
  const punkte = '…';
  let t = s;
  while (t.length > 0 && textBreite(t + punkte, groesse, fett) > breite) t = t.slice(0, -1);
  return t.trimEnd() + punkte;
}

const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
const zahl = (n) => (Math.round(n * 100) / 100).toString();
const farbe = (c) => c.map((x) => zahl(x)).join(' ');
const ascii = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };

export class Pdf {
  constructor() {
    this.breite = 595.28;
    this.hoehe = 841.89;
    this.seiten = [];
    this.bilder = [];
    this.aktuell = null;
  }

  neueSeite() {
    this.aktuell = { ops: [], bilder: new Set() };
    this.seiten.push(this.aktuell);
    return this.aktuell;
  }

  text(s, x, y, { groesse = 10, fett = false, ausrichtung = 'links', farbe: f = [0, 0, 0] } = {}) {
    const bytes = winAnsi(s);
    if (!bytes.length) return;
    const b = textBreite(s, groesse, fett);
    const px = ausrichtung === 'rechts' ? x - b : ausrichtung === 'mitte' ? x - b / 2 : x;
    this.aktuell.ops.push(`BT /${fett ? 'F2' : 'F1'} ${zahl(groesse)} Tf ${farbe(f)} rg ${zahl(px)} ${zahl(this.hoehe - y)} Td <${hex(bytes)}> Tj ET`);
  }

  linie(x1, y1, x2, y2, { staerke = 0.5, farbe: f = [0, 0, 0] } = {}) {
    this.aktuell.ops.push(`${farbe(f)} RG ${zahl(staerke)} w ${zahl(x1)} ${zahl(this.hoehe - y1)} m ${zahl(x2)} ${zahl(this.hoehe - y2)} l S`);
  }

  flaeche(x, y, b, h, f) {
    this.aktuell.ops.push(`${farbe(f)} rg ${zahl(x)} ${zahl(this.hoehe - y - h)} ${zahl(b)} ${zahl(h)} re f`);
  }

  /** JPEG-Bytes mit bekannter Pixelgroesse einsetzen. */
  bild(jpeg, pxB, pxH, x, y, b, h) {
    const nr = this.bilder.length + 1;
    this.bilder.push({ jpeg, pxB, pxH });
    this.aktuell.bilder.add(nr);
    this.aktuell.ops.push(`q ${zahl(b)} 0 0 ${zahl(h)} ${zahl(x)} ${zahl(this.hoehe - y - h)} cm /Im${nr} Do Q`);
  }

  /** Fertiges PDF als Blob. fuss(seiteNr, anzahl) darf auf jeder Seite noch zeichnen (Seitenzahl). */
  bauen(fuss) {
    if (fuss) {
      const alle = this.seiten.slice();
      alle.forEach((s, i) => { this.aktuell = s; fuss(i + 1, alle.length); });
    }
    const objekte = []; // Index 0 = Objekt 1
    const neu = (teile) => { objekte.push(teile); return objekte.length; };
    const katalog = neu(null);
    const seitenBaum = neu(null);
    const f1 = neu([ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')]);
    const f2 = neu([ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')]);
    const bildNr = this.bilder.map((b) => neu([
      ascii(`<< /Type /XObject /Subtype /Image /Width ${b.pxB} /Height ${b.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.jpeg.length} >>\nstream\n`),
      b.jpeg,
      ascii('\nendstream'),
    ]));
    const seitenNr = [];
    for (const s of this.seiten) {
      const inhalt = ascii(s.ops.join('\n'));
      const inhaltNr = neu([ascii(`<< /Length ${inhalt.length} >>\nstream\n`), inhalt, ascii('\nendstream')]);
      const xo = [...s.bilder].map((n) => `/Im${n} ${bildNr[n - 1]} 0 R`).join(' ');
      seitenNr.push(neu([ascii(`<< /Type /Page /Parent ${seitenBaum} 0 R /MediaBox [0 0 ${zahl(this.breite)} ${zahl(this.hoehe)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << ${xo} >> >> /Contents ${inhaltNr} 0 R >>`)]));
    }
    objekte[katalog - 1] = [ascii(`<< /Type /Catalog /Pages ${seitenBaum} 0 R >>`)];
    objekte[seitenBaum - 1] = [ascii(`<< /Type /Pages /Kids [${seitenNr.map((n) => `${n} 0 R`).join(' ')}] /Count ${seitenNr.length} >>`)];

    const teile = [ascii('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
    let pos = teile[0].length;
    const versatz = [];
    objekte.forEach((o, i) => {
      versatz.push(pos);
      const kopf = ascii(`${i + 1} 0 obj\n`);
      const fuss2 = ascii('\nendobj\n');
      teile.push(kopf, ...o, fuss2);
      pos += kopf.length + o.reduce((a, t) => a + t.length, 0) + fuss2.length;
    });
    let xref = `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n`;
    for (const v of versatz) xref += `${String(v).padStart(10, '0')} 00000 n \n`;
    xref += `trailer\n<< /Size ${objekte.length + 1} /Root ${katalog} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
    teile.push(ascii(xref));
    return new Blob(teile, { type: 'application/pdf' });
  }
}
