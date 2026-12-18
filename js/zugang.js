// Zugangscode. Ehrlich gesagt: eine Schranke vor der Seite, kein Tresor.
// Im Quelltext steht nur der Pruefwert (PBKDF2-SHA256), nie der Code selbst.
// Die Belege liegen auf dem Geraet. Wer das Geraet entsperrt in der Hand hat, kommt an die Daten.

import { ZUGANG } from './konfig.js';

const SCHLUESSEL = 'bb_zugang';
const FEHLER = 'bb_fehlversuche';

const ausBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function normalisiere(code) {
  return String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function pruefwert(code) {
  const schluessel = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: ausBase64(ZUGANG.salt), iterations: ZUGANG.runden },
    schluessel,
    256,
  );
  return new Uint8Array(bits);
}

function gleich(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

function lies(speicher, key) {
  try { return JSON.parse(speicher.getItem(key) || 'null'); } catch { return null; }
}

/** Wartezeit in Sekunden nach zu vielen Fehlversuchen (verlangsamt Raten auf diesem Geraet). */
export function wartezeit() {
  const f = lies(localStorage, FEHLER);
  if (!f || !f.bis) return 0;
  return Math.max(0, Math.ceil((f.bis - Date.now()) / 1000));
}

export async function pruefen(eingabe) {
  const warten = wartezeit();
  if (warten > 0) return { ok: false, warten };
  const code = normalisiere(eingabe);
  const ist = code.length >= 8 ? await pruefwert(code) : null;
  const soll = ausBase64(ZUGANG.hash);
  if (ist && gleich(ist, soll)) {
    try { localStorage.removeItem(FEHLER); } catch { /* egal */ }
    return { ok: true, warten: 0 };
  }
  const f = lies(localStorage, FEHLER) || { n: 0 };
  f.n += 1;
  f.bis = f.n >= 4 ? Date.now() + Math.min(600, 15 * 2 ** (f.n - 4)) * 1000 : 0;
  try { localStorage.setItem(FEHLER, JSON.stringify(f)); } catch { /* egal */ }
  return { ok: false, warten: wartezeit() };
}

const marke = () => ZUGANG.hash.slice(0, 16);

export function istEntsperrt() {
  const v = lies(sessionStorage, SCHLUESSEL) || lies(localStorage, SCHLUESSEL);
  return !!v && v.f === marke() && v.bis > Date.now();
}

/** dauerhaft: 30 Tage auf diesem Geraet, sonst bis der Tab geschlossen wird. */
export function merken(dauerhaft) {
  const v = JSON.stringify({ f: marke(), bis: Date.now() + (dauerhaft ? 30 * 864e5 : 12 * 36e5) });
  try { (dauerhaft ? localStorage : sessionStorage).setItem(SCHLUESSEL, v); } catch { /* egal */ }
}

export function sperren() {
  try { sessionStorage.removeItem(SCHLUESSEL); localStorage.removeItem(SCHLUESSEL); } catch { /* egal */ }
}
