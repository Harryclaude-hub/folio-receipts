// Verschluesselte Dateien fuer Sicherung und Uebertragung auf ein anderes Geraet. Ohne Server, ohne Fremdbibliothek.
//
// Es gibt genau EIN Verfahren und keine Auswahl (kein Algorithmus-Parameter, kein eigenes Passwort):
//   Code      : 16 Zeichen aus 31, zufaellig erzeugt (etwa 79 Bit), wird einmal angezeigt und nie gespeichert
//   Schluessel: PBKDF2-SHA-256, 600 000 Runden, zufaelliges Salz je Datei  ->  AES-256-GCM
//   Aufbau    : Kopf (46 Byte) + Stuecke zu je 1 MiB, jedes Stueck einzeln mit GCM versiegelt.
//               Zusaetzlich beglaubigt (AAD): der Kopf, die Nummer des Stuecks und die Marke "letztes Stueck".
//               So faellt jedes Umsortieren, Weglassen und Abschneiden von Stuecken auf.
//   Nonce     : zufaellige Basis je Datei, die Stuecknummer wird in die letzten 4 Byte eingerechnet.
//
// Kopf:  0..8 "BELEGBUCH" | 9 Version (1) | 10..13 Runden | 14..29 Salz | 30..41 Nonce-Basis | 42..45 Stueckgroesse

const MAGIE = 'BELEGBUCH';
const VERSION = 1;
const KOPF_LAENGE = 46;
const RUNDEN = 600000;
const STUECK = 1024 * 1024;
const TAG = 16;
const MIN_RUNDEN = 100000;
const MAX_RUNDEN = 5000000;
const MIN_STUECK = 64 * 1024;
const MAX_STUECK = 8 * 1024 * 1024;

export const CODE_ZEICHEN = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // ohne 0 O 1 I L
export const CODE_LAENGE = 16;

const enc = new TextEncoder();

/** Zufaelliger Code, gruppiert: "K7MQ-4XTN-ZP2R-9WBD". Gleichmaessig ohne Modulo-Verzerrung (Rejection Sampling). */
export function neuerCode() {
  const n = CODE_ZEICHEN.length;
  const grenze = 256 - (256 % n);
  let code = '';
  while (code.length < CODE_LAENGE) {
    const zufall = crypto.getRandomValues(new Uint8Array(32));
    for (const b of zufall) {
      if (b < grenze && code.length < CODE_LAENGE) code += CODE_ZEICHEN[b % n];
    }
  }
  return code.match(/.{4}/g).join('-');
}

/** Eingabe vereinheitlichen. Wirft einen verstaendlichen Fehler, wenn der Code offensichtlich nicht stimmen kann. */
export function codeNormalisieren(eingabe) {
  const roh = String(eingabe ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (!roh) throw new Error('Bitte den Code eingeben.');
  for (const z of roh) {
    if (!CODE_ZEICHEN.includes(z)) throw new Error('Im Code kommen die Zeichen 0, O, 1, I und L nicht vor. Bitte noch einmal ansehen.');
  }
  if (roh.length !== CODE_LAENGE) throw new Error(`Der Code hat ${CODE_LAENGE} Zeichen, eingegeben sind ${roh.length}.`);
  return roh;
}

/** Fehlt die Kennung "BELEGBUCH" am Anfang? Dann ist es eine normale (unverschluesselte) Datei. */
export async function istVerschluesselt(blob) {
  if (blob.size < KOPF_LAENGE) return false;
  const kopf = new Uint8Array(await blob.slice(0, MAGIE.length).arrayBuffer());
  return MAGIE.split('').every((c, i) => kopf[i] === c.charCodeAt(0));
}

async function schluesselAus(code, salz, runden) {
  const basis = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: runden },
    basis,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function nonceFuer(basis, nr) {
  const n = new Uint8Array(basis);
  const v = new DataView(n.buffer);
  v.setUint32(8, (v.getUint32(8) ^ nr) >>> 0);
  return n;
}

function aad(kopf, nr, letztes) {
  const a = new Uint8Array(KOPF_LAENGE + 5);
  a.set(kopf, 0);
  new DataView(a.buffer).setUint32(KOPF_LAENGE, nr);
  a[KOPF_LAENGE + 4] = letztes ? 1 : 0;
  return a;
}

/** Verschluesselt einen Blob mit dem Code (Rueckgabe: Blob). fortschritt(0..1) ist optional. */
export async function verschluesseln(blob, code, fortschritt) {
  const c = codeNormalisieren(code);
  const salz = crypto.getRandomValues(new Uint8Array(16));
  const basis = crypto.getRandomValues(new Uint8Array(12));
  const kopf = new Uint8Array(KOPF_LAENGE);
  kopf.set(enc.encode(MAGIE), 0);
  kopf[9] = VERSION;
  const v = new DataView(kopf.buffer);
  v.setUint32(10, RUNDEN);
  kopf.set(salz, 14);
  kopf.set(basis, 30);
  v.setUint32(42, STUECK);
  const schluessel = await schluesselAus(c, salz, RUNDEN);

  const teile = [kopf];
  const anzahl = Math.max(1, Math.ceil(blob.size / STUECK));
  for (let nr = 0; nr < anzahl; nr++) {
    const klar = await blob.slice(nr * STUECK, (nr + 1) * STUECK).arrayBuffer();
    const letztes = nr === anzahl - 1;
    const zu = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceFuer(basis, nr), additionalData: aad(kopf, nr, letztes), tagLength: TAG * 8 },
      schluessel,
      klar,
    );
    teile.push(zu);
    if (fortschritt) fortschritt((nr + 1) / anzahl);
  }
  return new Blob(teile, { type: 'application/octet-stream' });
}

/**
 * Entschluesselt. Wirft bei falschem Code, veraenderter oder abgeschnittener Datei immer denselben Fehler,
 * damit man aus der Meldung nichts ableiten kann.
 */
export async function entschluesseln(blob, code, fortschritt) {
  const FEHLER = 'Der Code stimmt nicht oder die Datei ist beschädigt.';
  const c = codeNormalisieren(code);
  if (!(await istVerschluesselt(blob))) throw new Error('Das ist keine verschlüsselte Folio-Datei.');
  const kopf = new Uint8Array(await blob.slice(0, KOPF_LAENGE).arrayBuffer());
  const v = new DataView(kopf.buffer);
  if (kopf[9] !== VERSION) throw new Error('Diese Datei stammt aus einer neueren Fassung des Folios. Bitte die Seite neu laden.');
  const runden = v.getUint32(10);
  const stueck = v.getUint32(42);
  if (runden < MIN_RUNDEN || runden > MAX_RUNDEN || stueck < MIN_STUECK || stueck > MAX_STUECK) throw new Error(FEHLER);
  const salz = kopf.slice(14, 30);
  const basis = kopf.slice(30, 42);
  const schluessel = await schluesselAus(c, salz, runden);

  const rest = blob.size - KOPF_LAENGE;
  if (rest < TAG) throw new Error(FEHLER);
  const voll = stueck + TAG;
  const anzahl = Math.ceil(rest / voll);
  const teile = [];
  try {
    for (let nr = 0; nr < anzahl; nr++) {
      const von = KOPF_LAENGE + nr * voll;
      const letztes = nr === anzahl - 1;
      const zu = await blob.slice(von, Math.min(von + voll, blob.size)).arrayBuffer();
      if (zu.byteLength < TAG) throw new Error(FEHLER);
      const klar = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonceFuer(basis, nr), additionalData: aad(kopf, nr, letztes), tagLength: TAG * 8 },
        schluessel,
        zu,
      );
      teile.push(klar);
      if (fortschritt) fortschritt((nr + 1) / anzahl);
    }
  } catch {
    throw new Error(FEHLER);
  }
  return new Blob(teile, { type: 'application/zip' });
}
