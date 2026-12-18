// Rechenkern des Folios. Reine Funktionen, keine Oberflaeche, keine Datenbank.
// Alle Geldbetraege sind ganze Cent (Integer). Datumswerte sind Text "JJJJ-MM-TT".

import { istSymbol, istFarbe, STANDARD_SYMBOL, STANDARD_FARBE } from './symbole.js';

export const WIEDERHOLUNGEN = {
  woechentlich: 'Jede Woche',
  monatlich: 'Jeden Monat',
  quartal: 'Jedes Quartal',
  jaehrlich: 'Jedes Jahr',
};

export const STANDARD_SAETZE = [20, 10, 13, 19, 7, 0];

// ---------- Zahlen ----------

/** Rundet kaufmaennisch (.5 weg von null), unempfindlich gegen Gleitkomma-Reste. */
export function rundeCent(x) {
  const vz = x < 0 ? -1 : 1;
  return vz * Math.round(Math.abs(x) + 1e-9);
}

/** "12,50", "12.50", "1.234,56", "1,234.56", "-3" -> Cent. Unlesbar -> null. */
export function parseBetrag(eingabe) {
  if (eingabe == null) return null;
  let t = String(eingabe).replace(/eur$/i, '').replace(/[€\s ']/g, '');
  if (t === '') return null;
  let negativ = false;
  if (t[0] === '-' || t[0] === '−') { negativ = true; t = t.slice(1); }
  else if (t[0] === '+') t = t.slice(1);
  if (!/^[0-9.,]+$/.test(t) || !/[0-9]/.test(t)) return null;

  const lastK = t.lastIndexOf(',');
  const lastP = t.lastIndexOf('.');
  let dez = -1;
  if (lastK >= 0 && lastP >= 0) dez = Math.max(lastK, lastP);
  else if (lastK >= 0) dez = lastK;
  else if (lastP >= 0) {
    const nach = t.length - lastP - 1;
    const punkte = t.split('.').length - 1;
    // "1.234" oder "12.345.678" sind Tausender, "12.5" und "12.50" sind Dezimal
    dez = (nach === 3 || punkte > 1) ? -1 : lastP;
  }
  const ganz = (dez >= 0 ? t.slice(0, dez) : t).replace(/[.,]/g, '');
  const bruch = dez >= 0 ? t.slice(dez + 1).replace(/[.,]/g, '') : '';
  if (ganz.length > 11 || bruch.length > 6) return null;
  let cent = (ganz === '' ? 0 : Number(ganz)) * 100;
  const b2 = (bruch + '00').slice(0, 2);
  cent += Number(b2);
  if (bruch.length > 2 && bruch[2] >= '5') cent += 1;
  if (!Number.isSafeInteger(cent)) return null;
  return negativ ? -cent : cent;
}

/** 123456 -> "1.234,56" */
export function formatZahl(cent) {
  const c = Math.round(Number(cent) || 0);
  const vz = c < 0 ? '-' : '';
  const a = Math.abs(c);
  const euro = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const rest = String(a % 100).padStart(2, '0');
  return `${vz}${euro},${rest}`;
}

export function formatEuro(cent) {
  return `${formatZahl(cent)} €`;
}

/** "20", "20 %", "5,5" -> Zahl zwischen 0 und 100, sonst null. */
export function parseSatz(eingabe) {
  if (eingabe == null) return null;
  const t = String(eingabe).replace(/[%\s]/g, '').replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}

export function formatSatz(n) {
  return `${String(Number(n)).replace('.', ',')} %`;
}

// ---------- Datum ----------

function teile(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function tageImMonat(jahr, monat) { return new Date(Date.UTC(jahr, monat, 0)).getUTCDate(); }
function zuIso(jahr, monat, tag) {
  return `${String(jahr).padStart(4, '0')}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`;
}

export function istDatum(iso) {
  const t = teile(iso);
  if (!t) return false;
  const [j, m, d] = t;
  return m >= 1 && m <= 12 && d >= 1 && d <= tageImMonat(j, m);
}

export function heuteIso(jetzt = new Date()) {
  return zuIso(jetzt.getFullYear(), jetzt.getMonth() + 1, jetzt.getDate());
}

export function datumAnzeigen(iso) {
  const t = teile(iso);
  return t ? `${String(t[2]).padStart(2, '0')}.${String(t[1]).padStart(2, '0')}.${t[0]}` : '';
}

export function addTage(iso, n) {
  const [j, m, d] = teile(iso);
  const x = new Date(Date.UTC(j, m - 1, d + n));
  return zuIso(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
}

/** Monate addieren; der 31. wird im kuerzeren Monat zum letzten Tag. */
export function addMonate(iso, n) {
  const [j, m, d] = teile(iso);
  const gesamt = j * 12 + (m - 1) + n;
  const nj = Math.floor(gesamt / 12);
  const nm = (gesamt % 12 + 12) % 12 + 1;
  return zuIso(nj, nm, Math.min(d, tageImMonat(nj, nm)));
}

/** k-te Wiederholung ab Start (k = 0 ist der Start selbst). Immer vom Start aus gerechnet, kein Abdriften. */
export function datumDerWiederholung(startIso, jede, k) {
  switch (jede) {
    case 'woechentlich': return addTage(startIso, 7 * k);
    case 'monatlich': return addMonate(startIso, k);
    case 'quartal': return addMonate(startIso, 3 * k);
    case 'jaehrlich': return addMonate(startIso, 12 * k);
    default: return null;
  }
}

/** Alle Wiederholungen ab rec.next, die bis heute (und bis rec.bis) faellig sind. */
export function faelligeWiederholungen(rec, startIso, heute, max = 500) {
  const aus = [];
  if (!rec || !(rec.every in WIEDERHOLUNGEN) || !istDatum(startIso)) return aus;
  let k = Math.max(1, Math.floor(rec.next || 1));
  while (aus.length < max) {
    const datum = datumDerWiederholung(startIso, rec.every, k);
    if (datum > heute) break;
    if (rec.bis && datum > rec.bis) break;
    aus.push({ k, datum });
    k += 1;
  }
  return aus;
}

// ---------- Summen ----------

export function leereSumme() {
  return { brutto: 0, netto: 0, ust: 0, count: 0, byRate: {} };
}

function schluessel(satz) { return String(Number(satz) || 0); }

/**
 * Brutto, Netto und Umsatzsteuer einer Rechnung, getrennt nach Steuersatz.
 * Je Steuersatz wird einmal gerundet (wie auf dem Kassenbon), nicht je Position.
 * Hat eine Position einen festen USt-Betrag (laut Beleg), gilt dieser statt der Rechnung.
 */
export function rechnungSummen(r) {
  const gruppen = {};
  for (const p of r.positionen || []) {
    const key = schluessel(p.satz);
    const g = (gruppen[key] ||= { offen: 0, fest: 0, festUst: 0 });
    const betrag = Math.round(Number(p.betrag) || 0);
    if (Number.isInteger(p.ust)) { g.fest += betrag; g.festUst += p.ust; }
    else g.offen += betrag;
  }
  const s = leereSumme();
  s.count = 1;
  for (const key of Object.keys(gruppen)) {
    const satz = Number(key);
    const g = gruppen[key];
    let brutto; let netto; let ust;
    if (r.modus === 'netto') {
      ust = g.festUst + rundeCent((g.offen * satz) / 100);
      netto = g.offen + g.fest;
      brutto = netto + ust;
    } else {
      ust = g.festUst + rundeCent((g.offen * satz) / (100 + satz));
      brutto = g.offen + g.fest;
      netto = brutto - ust;
    }
    s.byRate[key] = { brutto, netto, ust };
    s.brutto += brutto; s.netto += netto; s.ust += ust;
  }
  return s;
}

export function addSumme(ziel, s) {
  ziel.brutto += s.brutto; ziel.netto += s.netto; ziel.ust += s.ust; ziel.count += s.count;
  for (const [k, v] of Object.entries(s.byRate)) {
    const z = (ziel.byRate[k] ||= { brutto: 0, netto: 0, ust: 0 });
    z.brutto += v.brutto; z.netto += v.netto; z.ust += v.ust;
  }
  return ziel;
}

/** Steuersaetze einer Summe, aufsteigend sortiert: [[satz, {brutto,netto,ust}], ...] */
export function saetzeSortiert(summe) {
  return Object.entries(summe.byRate).sort((a, b) => Number(a[0]) - Number(b[0]));
}

// ---------- Ordnerbaum ----------

export function kinderVon(knoten, parentId) {
  const liste = [];
  for (const k of knoten.values()) if ((k.parentId || null) === (parentId || null)) liste.push(k);
  return liste.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Die ID selbst und alle Unterordner (beliebig tief). */
export function nachkommenIds(knoten, id) {
  const ergebnis = new Set([id]);
  let neu = true;
  while (neu) {
    neu = false;
    for (const k of knoten.values()) {
      if (k.parentId && ergebnis.has(k.parentId) && !ergebnis.has(k.id)) { ergebnis.add(k.id); neu = true; }
    }
  }
  return ergebnis;
}

export function pfadNamen(knoten, id) {
  const namen = [];
  const gesehen = new Set();
  let aktuell = id ? knoten.get(id) : null;
  while (aktuell && !gesehen.has(aktuell.id)) {
    gesehen.add(aktuell.id);
    namen.unshift(aktuell.name);
    aktuell = aktuell.parentId ? knoten.get(aktuell.parentId) : null;
  }
  return namen;
}

/**
 * Macht einen Ordnerbaum heil: Ordner, deren Elternordner fehlt oder die in einem Kreis haengen, kommen auf die oberste Ebene.
 * Aendert die Eintraege in `knoten` (Map id -> Ordner) und gibt die geaenderten zurueck.
 */
export function bereinigeBaum(knoten) {
  const geaendert = [];
  for (const k of knoten.values()) {
    if (k.parentId && !knoten.has(k.parentId)) { k.parentId = null; geaendert.push(k); continue; }
    const gesehen = new Set([k.id]);
    let p = k.parentId;
    while (p) {
      if (gesehen.has(p)) { k.parentId = null; geaendert.push(k); break; }
      gesehen.add(p);
      p = knoten.get(p)?.parentId;
    }
  }
  return geaendert;
}

/**
 * Summen stufenweise: je Ordner alles darin und darunter, ganz oben alles zusammen.
 * Rechnungen, deren Ordner es nicht mehr gibt, zaehlen als "ohne Ordner".
 * Rueckgabe: { gesamt, nach: Map<ordnerId, Summe> }
 */
export function baumSummen(knoten, rechnungen) {
  const direkt = new Map();
  const gesamt = leereSumme();
  for (const r of rechnungen) {
    const s = rechnungSummen(r);
    addSumme(gesamt, s);
    if (r.ordnerId && knoten.has(r.ordnerId)) {
      if (!direkt.has(r.ordnerId)) direkt.set(r.ordnerId, leereSumme());
      addSumme(direkt.get(r.ordnerId), s);
    }
  }
  const kinder = new Map();
  for (const k of knoten.values()) {
    const p = k.parentId && knoten.has(k.parentId) ? k.parentId : null;
    if (!kinder.has(p)) kinder.set(p, []);
    kinder.get(p).push(k.id);
  }
  const nach = new Map();
  const berechne = (id, besucht) => {
    if (nach.has(id)) return nach.get(id);
    const s = leereSumme();
    if (besucht.has(id)) return s;
    besucht.add(id);
    if (direkt.has(id)) addSumme(s, direkt.get(id));
    for (const kid of kinder.get(id) || []) addSumme(s, berechne(kid, besucht));
    nach.set(id, s);
    return s;
  };
  for (const id of knoten.keys()) berechne(id, new Set());
  return { gesamt, nach };
}

// ---------- Pruefen und Bereinigen (Import, Datenbank) ----------

const ID_MUSTER = /^[A-Za-z0-9_-]{1,64}$/;
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function pruefeKnoten(o) {
  if (!o || typeof o !== 'object' || !ID_MUSTER.test(o.id || '')) return null;
  const name = text(o.name, 100).trim();
  if (!name) return null;
  return {
    id: o.id,
    name,
    parentId: typeof o.parentId === 'string' && ID_MUSTER.test(o.parentId) ? o.parentId : null,
    symbol: istSymbol(o.symbol) ? o.symbol : STANDARD_SYMBOL,
    farbe: istFarbe(o.farbe) ? o.farbe : STANDARD_FARBE,
    logoId: typeof o.logoId === 'string' && ID_MUSTER.test(o.logoId) ? o.logoId : null,
    erstellt: Number.isFinite(o.erstellt) ? o.erstellt : Date.now(),
  };
}

export function neuerKnoten({ name, parentId = null, symbol = STANDARD_SYMBOL, farbe = STANDARD_FARBE, logoId = null }) {
  return {
    id: neueId(),
    name: String(name).trim().slice(0, 100),
    parentId: parentId || null,
    symbol: istSymbol(symbol) ? symbol : STANDARD_SYMBOL,
    farbe: istFarbe(farbe) ? farbe : STANDARD_FARBE,
    logoId,
    erstellt: Date.now(),
  };
}

/**
 * Darf der Ordner `id` unter `zielId` (null = oberste Ebene) liegen?
 * Nicht in sich selbst und nicht in einem eigenen Unterordner (sonst waere der Baum ein Kreis).
 */
export function darfKnotenVerschieben(knoten, id, zielId) {
  if (!knoten.has(id)) return false;
  if (zielId != null && !knoten.has(zielId)) return false;
  if (zielId == null) return true;
  return !nachkommenIds(knoten, id).has(zielId);
}

export function pruefeRechnung(o) {
  if (!o || typeof o !== 'object' || !ID_MUSTER.test(o.id || '')) return null;
  const positionen = [];
  for (const p of Array.isArray(o.positionen) ? o.positionen.slice(0, 200) : []) {
    if (!p || typeof p !== 'object') continue;
    const satz = Number(p.satz);
    const betrag = Number(p.betrag);
    positionen.push({
      id: ID_MUSTER.test(p.id || '') ? p.id : neueId(),
      text: text(p.text, 200),
      satz: Number.isFinite(satz) && satz >= 0 && satz <= 100 ? satz : 0,
      betrag: Number.isSafeInteger(betrag) && Math.abs(betrag) < 1e11 ? betrag : 0,
      ust: Number.isSafeInteger(p.ust) && Math.abs(p.ust) < 1e11 ? p.ust : null,
    });
  }
  let rec = null;
  if (o.rec && o.rec.every in WIEDERHOLUNGEN) {
    rec = {
      every: o.rec.every,
      bis: istDatum(o.rec.bis) ? o.rec.bis : null,
      next: Number.isSafeInteger(o.rec.next) && o.rec.next >= 1 && o.rec.next < 1e6 ? o.rec.next : 1,
    };
  }
  return {
    id: o.id,
    ordnerId: typeof o.ordnerId === 'string' && ID_MUSTER.test(o.ordnerId) ? o.ordnerId : null,
    laden: text(o.laden, 200),
    nummer: text(o.nummer, 100),
    datum: istDatum(o.datum) ? o.datum : heuteIso(),
    notiz: text(o.notiz, 2000),
    modus: o.modus === 'netto' ? 'netto' : 'brutto',
    positionen,
    fotoIds: (Array.isArray(o.fotoIds) ? o.fotoIds : []).filter((f) => typeof f === 'string' && ID_MUSTER.test(f)).slice(0, 100),
    rec,
    recOf: typeof o.recOf === 'string' && ID_MUSTER.test(o.recOf) ? o.recOf : null,
    recK: Number.isSafeInteger(o.recK) ? o.recK : null,
    erstellt: Number.isFinite(o.erstellt) ? o.erstellt : Date.now(),
    geaendert: Number.isFinite(o.geaendert) ? o.geaendert : Date.now(),
  };
}

export function neueId() {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function neueRechnung(ordnerId, satz = 20) {
  const jetzt = Date.now();
  return {
    id: neueId(),
    ordnerId: ordnerId || null,
    laden: '',
    nummer: '',
    datum: heuteIso(),
    notiz: '',
    modus: 'brutto',
    positionen: [{ id: neueId(), text: '', satz, betrag: 0, ust: null }],
    fotoIds: [],
    rec: null,
    recOf: null,
    recK: null,
    erstellt: jetzt,
    geaendert: jetzt,
  };
}

/** Eine Rechnung ohne jeden Inhalt wird beim Verlassen verworfen. */
export function istLeer(r) {
  if (r.fotoIds.length || r.laden.trim() || r.nummer.trim() || r.notiz.trim() || r.rec) return false;
  return r.positionen.every((p) => !p.betrag && !p.text.trim() && p.ust == null);
}

/** Kopie fuer Duplizieren und Wiederholung: neue IDs, keine Fotos, keine Wiederholungsregel. */
export function kopieVon(r, datum, extra = {}) {
  const jetzt = Date.now();
  return {
    ...r,
    id: neueId(),
    datum,
    positionen: r.positionen.map((p) => ({ ...p, id: neueId() })),
    fotoIds: [],
    rec: null,
    recOf: null,
    recK: null,
    erstellt: jetzt,
    geaendert: jetzt,
    ...extra,
  };
}
