// Minimaler ZIP-Schreiber und -Leser (ohne Fremdbibliothek), fuer das Backup.
// Schreiben: unkomprimiert ("stored"), Fotos sind ohnehin schon JPEG.
// Lesen: unkomprimiert und deflate (damit auch ein neu gepacktes Backup geht).

const TABELLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes, start = 0xffffffff) {
  let c = start;
  for (let i = 0; i < bytes.length; i++) c = TABELLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return c;
}

function dosZeit(d) {
  const zeit = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const datum = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [zeit, datum];
}

async function bytesVon(daten) {
  if (daten instanceof Uint8Array) return daten;
  if (typeof daten === 'string') return new TextEncoder().encode(daten);
  return new Uint8Array(await daten.arrayBuffer());
}

/**
 * eintraege: [{ name, daten }] mit daten = Uint8Array | string | Blob
 * Rueckgabe: Blob (application/zip). Grosse Fotos werden nacheinander gelesen und nicht alle gleichzeitig gehalten.
 */
export async function zipBauen(eintraege) {
  const teile = [];
  const zentral = [];
  let versatz = 0;
  const [zeit, datum] = dosZeit(new Date());
  const enc = new TextEncoder();

  for (const e of eintraege) {
    const name = enc.encode(e.name);
    const bytes = await bytesVon(e.daten);
    const crc = (crc32(bytes) ^ 0xffffffff) >>> 0;
    const groesse = bytes.length;
    // Der Blob-Inhalt wird behalten, der Zwischenspeicher aber nicht: bei Blobs verweist der Teil auf den Original-Blob.
    const inhalt = e.daten instanceof Blob ? e.daten : bytes;

    const lokal = new DataView(new ArrayBuffer(30));
    lokal.setUint32(0, 0x04034b50, true);
    lokal.setUint16(4, 20, true);
    lokal.setUint16(6, 0x0800, true);
    lokal.setUint16(8, 0, true);
    lokal.setUint16(10, zeit, true);
    lokal.setUint16(12, datum, true);
    lokal.setUint32(14, crc, true);
    lokal.setUint32(18, groesse, true);
    lokal.setUint32(22, groesse, true);
    lokal.setUint16(26, name.length, true);
    lokal.setUint16(28, 0, true);
    teile.push(lokal.buffer, name, inhalt);

    const z = new DataView(new ArrayBuffer(46));
    z.setUint32(0, 0x02014b50, true);
    z.setUint16(4, 20, true);
    z.setUint16(6, 20, true);
    z.setUint16(8, 0x0800, true);
    z.setUint16(10, 0, true);
    z.setUint16(12, zeit, true);
    z.setUint16(14, datum, true);
    z.setUint32(16, crc, true);
    z.setUint32(20, groesse, true);
    z.setUint32(24, groesse, true);
    z.setUint16(28, name.length, true);
    z.setUint32(42, versatz, true);
    zentral.push(z.buffer, name);

    versatz += 30 + name.length + groesse;
  }

  let zentralGroesse = 0;
  for (const t of zentral) zentralGroesse += t.byteLength ?? t.length;
  const ende = new DataView(new ArrayBuffer(22));
  ende.setUint32(0, 0x06054b50, true);
  ende.setUint16(8, eintraege.length, true);
  ende.setUint16(10, eintraege.length, true);
  ende.setUint32(12, zentralGroesse, true);
  ende.setUint32(16, versatz, true);
  return new Blob([...teile, ...zentral, ende.buffer], { type: 'application/zip' });
}

async function entpacken(bytes) {
  const strom = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(strom).arrayBuffer());
}

/**
 * Liest ein ZIP. Rueckgabe: Map<Name, () => Promise<Uint8Array>>. Nichts wird vorab entpackt.
 * grenzeByte begrenzt die entpackte Groesse je Datei (Schutz vor ZIP-Bomben).
 */
export async function zipLesen(blob, grenzeByte = 300 * 1024 * 1024) {
  if (blob.size < 22) throw new Error('Keine ZIP-Datei.');
  const hinten = new Uint8Array(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
  let e = -1;
  for (let i = hinten.length - 22; i >= 0; i--) {
    if (hinten[i] === 0x50 && hinten[i + 1] === 0x4b && hinten[i + 2] === 0x05 && hinten[i + 3] === 0x06) { e = i; break; }
  }
  if (e < 0) throw new Error('Keine ZIP-Datei.');
  const ev = new DataView(hinten.buffer, hinten.byteOffset + e, 22);
  const anzahl = ev.getUint16(10, true);
  const zGroesse = ev.getUint32(12, true);
  const zStart = ev.getUint32(16, true);
  if (zStart + zGroesse > blob.size || anzahl > 20000) throw new Error('ZIP-Datei beschaedigt.');
  const z = new Uint8Array(await blob.slice(zStart, zStart + zGroesse).arrayBuffer());
  const zv = new DataView(z.buffer, z.byteOffset, z.length);
  const dec = new TextDecoder();
  const karte = new Map();
  let p = 0;
  for (let i = 0; i < anzahl; i++) {
    if (p + 46 > z.length || zv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Datei beschaedigt.');
    const methode = zv.getUint16(p + 10, true);
    const csize = zv.getUint32(p + 20, true);
    const usize = zv.getUint32(p + 24, true);
    const nl = zv.getUint16(p + 28, true);
    const el = zv.getUint16(p + 30, true);
    const cl = zv.getUint16(p + 32, true);
    const lokal = zv.getUint32(p + 42, true);
    const name = dec.decode(z.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    if (name.endsWith('/')) continue;
    if (usize > grenzeByte) throw new Error('Eine Datei im Backup ist zu gross.');
    karte.set(name, async () => {
      const kopf = new DataView(await blob.slice(lokal, lokal + 30).arrayBuffer());
      if (kopf.getUint32(0, true) !== 0x04034b50) throw new Error('ZIP-Datei beschaedigt.');
      const start = lokal + 30 + kopf.getUint16(26, true) + kopf.getUint16(28, true);
      if (start + csize > blob.size) throw new Error('ZIP-Datei beschaedigt.');
      const roh = new Uint8Array(await blob.slice(start, start + csize).arrayBuffer());
      if (methode === 0) return roh;
      if (methode === 8) {
        const aus = await entpacken(roh);
        if (aus.length > grenzeByte) throw new Error('Eine Datei im Backup ist zu gross.');
        return aus;
      }
      throw new Error('Unbekanntes ZIP-Verfahren.');
    });
  }
  return karte;
}
