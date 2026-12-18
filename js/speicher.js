// Lokaler Speicher auf dem Geraet (IndexedDB). Keine Verbindung ins Netz.
// Stores: knoten (Projekte und Ordner), rechnungen, fotos (Bild + Vorschau), meta (Einstellungen).

const NAME = 'folio';
const VERSION = 1;
let db = null;

export function oeffnen() {
  if (db) return Promise.resolve(db);
  return new Promise((ok, fehler) => {
    if (!('indexedDB' in globalThis)) { fehler(new Error('Dieser Browser kann nichts lokal speichern.')); return; }
    const q = indexedDB.open(NAME, VERSION);
    q.onupgradeneeded = () => {
      const d = q.result;
      d.createObjectStore('knoten', { keyPath: 'id' });
      d.createObjectStore('rechnungen', { keyPath: 'id' });
      const f = d.createObjectStore('fotos', { keyPath: 'id' });
      f.createIndex('rechnungId', 'rechnungId');
      d.createObjectStore('meta');
    };
    q.onsuccess = () => {
      db = q.result;
      db.onversionchange = () => { db.close(); db = null; };
      ok(db);
    };
    q.onerror = () => fehler(q.error || new Error('Speicher konnte nicht geoeffnet werden.'));
    q.onblocked = () => fehler(new Error('Speicher ist von einem anderen Tab blockiert.'));
  });
}

function lauf(stores, modus, fn) {
  return oeffnen().then((d) => new Promise((ok, fehler) => {
    const t = d.transaction(stores, modus);
    let ergebnis;
    t.oncomplete = () => ok(ergebnis);
    t.onerror = () => fehler(t.error);
    t.onabort = () => fehler(t.error || new Error('Speichern abgebrochen (vielleicht ist der Speicher voll).'));
    ergebnis = fn(t);
  }));
}

const anfrage = (q) => new Promise((ok, fehler) => { q.onsuccess = () => ok(q.result); q.onerror = () => fehler(q.error); });

export async function alle(store) {
  const d = await oeffnen();
  return anfrage(d.transaction(store, 'readonly').objectStore(store).getAll());
}

export async function holen(store, key) {
  const d = await oeffnen();
  return anfrage(d.transaction(store, 'readonly').objectStore(store).get(key));
}

export function setzen(store, objekte) {
  const liste = Array.isArray(objekte) ? objekte : [objekte];
  return lauf([store], 'readwrite', (t) => { const s = t.objectStore(store); for (const o of liste) s.put(o); });
}

export function loeschen(store, keys) {
  const liste = Array.isArray(keys) ? keys : [keys];
  return lauf([store], 'readwrite', (t) => { const s = t.objectStore(store); for (const k of liste) s.delete(k); });
}

export function leeren(stores) {
  return lauf(stores, 'readwrite', (t) => { for (const s of stores) t.objectStore(s).clear(); });
}


export async function metaLesen() {
  const d = await oeffnen();
  const s = d.transaction('meta', 'readonly').objectStore('meta');
  const [keys, werte] = await Promise.all([anfrage(s.getAllKeys()), anfrage(s.getAll())]);
  const o = {};
  keys.forEach((k, i) => { o[k] = werte[i]; });
  return o;
}

export function metaSetzen(key, wert) {
  return lauf(['meta'], 'readwrite', (t) => { t.objectStore('meta').put(wert, key); });
}

/** Speicherstatus: dauerhaft gesichert? Wie viel belegt? */
export async function status() {
  const s = { dauerhaft: null, belegt: null, kontingent: null };
  try {
    if (navigator.storage?.persisted) s.dauerhaft = await navigator.storage.persisted();
    if (navigator.storage?.estimate) {
      const e = await navigator.storage.estimate();
      s.belegt = e.usage ?? null;
      s.kontingent = e.quota ?? null;
    }
  } catch { /* egal */ }
  return s;
}

export async function dauerhaftAnfragen() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* egal */ }
  return false;
}
