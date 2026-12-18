// Gemeinsamer Zustand der App im Arbeitsspeicher und kleine Bausteine, die mehrere Ansichten brauchen.

import * as S from './speicher.js';
import { h, icon } from './ui.js';

export const state = {
  knoten: new Map(), // Projekte und Ordner
  rechnungen: new Map(),
  entwuerfe: new Map(), // neue Rechnungen, die noch leer sind
  meta: {},
};

const thumbUrls = new Map();

/** Kleines Bild (Vorschau) zu einer Foto-ID. Laedt nach, sobald es da ist. */
export function thumbBild(fotoId, alt = '') {
  const img = h('img', { alt, decoding: 'async', draggable: 'false' });
  const u = thumbUrls.get(fotoId);
  if (u) img.src = u;
  else {
    S.holen('fotos', fotoId).then((f) => {
      if (!f) return;
      const url = URL.createObjectURL(f.vorschau || f.blob);
      thumbUrls.set(fotoId, url);
      img.src = url;
    }).catch(() => {});
  }
  return img;
}

export function vergissThumb(fotoId) {
  const u = thumbUrls.get(fotoId);
  if (u) URL.revokeObjectURL(u);
  thumbUrls.delete(fotoId);
}

export function vergissAlleThumbs() {
  for (const u of thumbUrls.values()) URL.revokeObjectURL(u);
  thumbUrls.clear();
}

/** Das Zeichen eines Ordners: eigenes Bild oder Symbol, in der Ordnerfarbe. knoten = null zeigt "alles". */
export function ordnerIcon(k, klasse = '') {
  if (!k) return h('span', { class: `ordner-icon ${klasse}`.trim(), 'data-farbe': 'grau' }, icon('raster'));
  return h('span', { class: `ordner-icon ${klasse}`.trim(), 'data-farbe': k.farbe || 'gruen' },
    k.logoId ? thumbBild(k.logoId) : icon(k.symbol || 'ordner'));
}
