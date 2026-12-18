// Auswertung fuers Dashboard. Reine Funktionen auf Rechnungslisten, ohne Oberflaeche.
// Datumswerte "JJJJ-MM-TT", Betraege in Cent. "heute" wird immer mitgegeben (testbar, kein versteckter Zeitzugriff).

import {
  rechnungSummen, addSumme, leereSumme, datumDerWiederholung, istDatum, addTage, WIEDERHOLUNGEN,
} from './rechnen.js';

export const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const MONATE_LANG = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** "2026-10-21" -> "2026-10" */
export const monatVon = (iso) => String(iso).slice(0, 7);

/** Den Monat davor, "2026-01" -> "2025-12" */
export function monatDavor(monat, n = 1) {
  const [j, m] = monat.split('-').map(Number);
  const gesamt = j * 12 + (m - 1) - n;
  return `${String(Math.floor(gesamt / 12)).padStart(4, '0')}-${String((gesamt % 12) + 1).padStart(2, '0')}`;
}

/**
 * Die letzten `anzahl` Monate (aelteste zuerst, der aktuelle Monat zuletzt) mit Summen.
 * Rechnungen ausserhalb des Zeitraums und solche mit Datum nach heute zaehlen nicht mit.
 */
export function monatsReihe(rechnungen, heute, anzahl = 12) {
  const aktuell = monatVon(heute);
  const reihe = [];
  for (let i = anzahl - 1; i >= 0; i--) {
    const key = monatDavor(aktuell, i);
    reihe.push({ key, jahr: Number(key.slice(0, 4)), monat: Number(key.slice(5, 7)), brutto: 0, netto: 0, ust: 0, count: 0 });
  }
  const index = new Map(reihe.map((m, i) => [m.key, i]));
  for (const r of rechnungen) {
    if (r.datum > heute) continue;
    const i = index.get(monatVon(r.datum));
    if (i === undefined) continue;
    const s = rechnungSummen(r);
    const m = reihe[i];
    m.brutto += s.brutto; m.netto += s.netto; m.ust += s.ust; m.count += 1;
  }
  return reihe;
}

/** Prozentuale Veraenderung von alt zu neu, auf ganze Prozent gerundet. null, wenn alt nichts war. */
export function veraenderung(neu, alt) {
  if (!alt) return null;
  return Math.round(((neu - alt) / Math.abs(alt)) * 100);
}

/**
 * Kennzahlen fuer die Kopfkarten.
 * schnitt: durchschnittliche Ausgaben je Monat, gerechnet ab dem ersten Monat mit einer Rechnung (hoechstens 12 Monate).
 */
export function kennzahlen(rechnungen, heute) {
  const gesamt = leereSumme();
  for (const r of rechnungen) addSumme(gesamt, rechnungSummen(r));
  const reihe = monatsReihe(rechnungen, heute, 12);
  const dieser = reihe[reihe.length - 1];
  const vorher = reihe[reihe.length - 2];
  const ersterMitDaten = reihe.findIndex((m) => m.count > 0);
  const monateMitSpanne = ersterMitDaten < 0 ? 0 : reihe.length - ersterMitDaten;
  const summe12 = reihe.reduce((a, m) => a + m.brutto, 0);
  return {
    gesamt,
    dieserMonat: dieser,
    vormonat: vorher,
    veraenderungZumVormonat: veraenderung(dieser.brutto, vorher.brutto),
    schnittProMonat: monateMitSpanne ? Math.round(summe12 / monateMitSpanne) : 0,
    anzahl: gesamt.count,
  };
}

/**
 * Anstehende Rechnungen: Rechnungen mit Datum in der Zukunft und die naechsten Termine wiederkehrender Rechnungen,
 * jeweils bis `tage` Tage voraus. Aelteste Termine zuerst.
 * Rueckgabe: [{ datum, laden, brutto, art: 'wiederkehrend' | 'geplant', jede, rechnung }]
 */
export function anstehend(rechnungen, heute, tage = 90, max = 50) {
  const grenze = addTage(heute, tage);
  const liste = [];
  for (const r of rechnungen) {
    const brutto = rechnungSummen(r).brutto;
    if (r.datum > heute && r.datum <= grenze) {
      liste.push({ datum: r.datum, laden: r.laden, brutto, art: r.rec ? 'wiederkehrend' : 'geplant', jede: r.rec ? r.rec.every : null, rechnung: r });
    }
    if (r.rec && r.rec.every in WIEDERHOLUNGEN && istDatum(r.datum)) {
      let k = Math.max(1, Math.floor(r.rec.next || 1));
      for (let n = 0; n < 400; n++, k++) {
        const d = datumDerWiederholung(r.datum, r.rec.every, k);
        if (d > grenze || (r.rec.bis && d > r.rec.bis)) break;
        if (d <= heute) continue; // wird beim Oeffnen angelegt, steht nicht mehr aus
        liste.push({ datum: d, laden: r.laden, brutto, art: 'wiederkehrend', jede: r.rec.every, rechnung: r });
      }
    }
  }
  liste.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  return liste.slice(0, max);
}

/** Summe der Termine, die in den naechsten `tage` Tagen anstehen. */
export function summeAnstehend(liste, heute, tage) {
  const grenze = addTage(heute, tage);
  return liste.filter((e) => e.datum <= grenze).reduce((a, e) => a + e.brutto, 0);
}

/** Die Laeden mit den hoechsten Ausgaben. Schreibweise (Gross/Klein, Leerzeichen) wird zusammengefasst. */
export function topLaeden(rechnungen, n = 5) {
  const karte = new Map();
  for (const r of rechnungen) {
    const name = (r.laden || '').trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase('de');
    const e = karte.get(key) || { laden: name, brutto: 0, count: 0 };
    e.brutto += rechnungSummen(r).brutto;
    e.count += 1;
    karte.set(key, e);
  }
  return [...karte.values()].sort((a, b) => b.brutto - a.brutto || a.laden.localeCompare(b.laden, 'de')).slice(0, n);
}

/** Aufrunden auf eine "glatte" Obergrenze fuer die Achse: 1, 2, 2,5, 5 oder 10 mal Zehnerpotenz. */
export function glatteObergrenze(wert) {
  if (!(wert > 0)) return 100;
  const exp = Math.pow(10, Math.floor(Math.log10(wert)));
  const f = wert / exp;
  const schritt = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return schritt * exp;
}

/** Kurze Betragsschreibweise fuer Achsen: 950 -> "9,50 €" wird zu "10 €"; 123456 -> "1,2 Tsd. €" (Eingabe in Cent). */
export function kurzEuro(cent) {
  const euro = cent / 100;
  const a = Math.abs(euro);
  const z = (x, stellen) => x.toFixed(stellen).replace('.', ',').replace(/,0+$/, '').replace(/(,\d*?)0+$/, '$1');
  if (a >= 1e6) return `${z(euro / 1e6, 1)} Mio. €`;
  if (a >= 1000) return `${z(euro / 1000, 1)} Tsd. €`;
  return `${z(euro, a < 10 ? 1 : 0)} €`;
}
