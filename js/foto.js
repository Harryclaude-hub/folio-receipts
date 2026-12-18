// Foto aufbereiten: auf eine sinnvolle Groesse verkleinern (spart Speicher), Drehung aus dem Foto uebernehmen,
// dazu eine kleine Vorschau fuer die Listen.

const MAX_KANTE = 2000;
const VORSCHAU = 320;

async function laden(datei) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(datei, { imageOrientation: 'from-image' }); } catch { /* weiter mit Image */ }
  }
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function alsJpeg(quelle, b, h, qualitaet) {
  const c = document.createElement('canvas');
  c.width = b; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, b, h);
  ctx.drawImage(quelle, 0, 0, b, h);
  return new Promise((ok, fehler) => c.toBlob((blob) => (blob ? ok(blob) : fehler(new Error('Bild konnte nicht umgewandelt werden.'))), 'image/jpeg', qualitaet));
}

export async function fotoAufbereiten(datei) {
  if (!datei || !String(datei.type).startsWith('image/')) throw new Error('Das ist kein Bild.');
  if (datei.size > 60 * 1024 * 1024) throw new Error('Das Bild ist zu gross (ueber 60 MB).');
  const bild = await laden(datei);
  const w = bild.width; const h = bild.height;
  if (!w || !h) throw new Error('Das Bild konnte nicht gelesen werden.');
  const f = Math.min(1, MAX_KANTE / Math.max(w, h));
  const b = Math.max(1, Math.round(w * f)); const hh = Math.max(1, Math.round(h * f));
  const blob = await alsJpeg(bild, b, hh, 0.82);
  const fv = Math.min(1, VORSCHAU / Math.max(w, h));
  const vorschau = await alsJpeg(bild, Math.max(1, Math.round(w * fv)), Math.max(1, Math.round(h * fv)), 0.7);
  if (bild.close) bild.close();
  return { blob, vorschau, b, h: hh };
}

/** Vorschau (kleines JPEG) aus einem vorhandenen Foto, fuer eingespielte Sicherungen. */
export async function vorschauVon(blob) {
  const bild = await laden(blob);
  const f = Math.min(1, VORSCHAU / Math.max(bild.width, bild.height));
  const v = await alsJpeg(bild, Math.max(1, Math.round(bild.width * f)), Math.max(1, Math.round(bild.height * f)), 0.7);
  if (bild.close) bild.close();
  return v;
}

/** Ordner-Bild: aus der Bildmitte quadratisch ausschneiden, 192 x 192 Pixel, JPEG. Rueckgabe: Blob. */
export async function logoAufbereiten(datei) {
  if (!datei || !String(datei.type).startsWith('image/')) throw new Error('Das ist kein Bild.');
  if (datei.size > 40 * 1024 * 1024) throw new Error('Das Bild ist zu groß (über 40 MB).');
  const bild = await laden(datei);
  const seite = Math.min(bild.width, bild.height);
  if (!seite) throw new Error('Das Bild konnte nicht gelesen werden.');
  const KANTE = 192;
  const c = document.createElement('canvas');
  c.width = KANTE; c.height = KANTE;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, KANTE, KANTE);
  ctx.drawImage(bild, (bild.width - seite) / 2, (bild.height - seite) / 2, seite, seite, 0, 0, KANTE, KANTE);
  if (bild.close) bild.close();
  return new Promise((ok, fehler) => c.toBlob((b) => (b ? ok(b) : fehler(new Error('Bild konnte nicht umgewandelt werden.'))), 'image/jpeg', 0.85));
}
