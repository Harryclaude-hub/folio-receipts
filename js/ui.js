// Kleine Oberflaechen-Helfer. Texte gehen immer ueber textContent, nie als HTML.

import { ORDNER_SYMBOLE } from './symbole.js';

export function h(tag, attrs, ...kinder) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'multiple') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const anhaengen = (x) => {
    if (x == null || x === false) return;
    if (Array.isArray(x)) x.forEach(anhaengen);
    else el.append(x instanceof Node ? x : document.createTextNode(String(x)));
  };
  kinder.forEach(anhaengen);
  // Eingabefelder bekommen einen Namen (Browser-Hinweis, Autofill-Verhalten ist ueber autocomplete geregelt)
  if ((tag === 'input' || tag === 'select' || tag === 'textarea') && !el.name) {
    el.name = String((attrs && (attrs['aria-label'] || attrs.id || attrs.type)) || 'feld').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'feld';
  }
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';

/** SVG-Element bauen (fuer Diagramme), ebenfalls ohne HTML-Text. */
export function s(tag, attrs, ...kinder) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  kinder.flat(Infinity).forEach((x) => { if (x != null && x !== false) el.append(x); });
  return el;
}

// Bedien-Symbole, feste Konstanten (kein Nutzertext). Die Ordner-Symbole kommen aus symbole.js.
const SYMBOLE = {
  ordner: ORDNER_SYMBOLE.ordner.pfad,
  plus: 'M12 5v14M5 12h14',
  zurueck: 'M15 5l-7 7 7 7',
  weiter: 'M9 5l7 7-7 7',
  runter: 'M6 9l6 6 6-6',
  mehr: 'M5 12h.01M12 12h.01M19 12h.01',
  kamera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  bild: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01',
  papierkorb: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  wiederholen: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  kopie: 'M9 9h11v11H9zM5 15V4h11',
  herunter: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  hoch: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  schloss: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  zu: 'M6 6l12 12M18 6L6 18',
  beleg: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  suche: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  haken: 'M5 12l5 5 9-10',
  stift: 'M4 20l4-1 11-11-3-3L5 16zM14 7l3 3',
  raster: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  eingang: 'M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5',
  verschieben: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 13h6M13 11l2 2-2 2',
  auswaehlen: 'M5 5h14v14H5zM8.500 12l2.500 2.500 4.500-5',
  teilen: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
  kalender: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4',
  pfeilHoch: 'M7 17l10-10M9 7h8v8',
  pfeilRunter: 'M7 7l10 10M17 9v8H9',
  info: 'M12 11v5M12 8h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  menue: 'M4 7h16M4 12h16M4 17h16',
};

export function icon(name, klasse = '') {
  const pfad = (Object.hasOwn(SYMBOLE, name) && SYMBOLE[name]) || (Object.hasOwn(ORDNER_SYMBOLE, name) && ORDNER_SYMBOLE[name].pfad) || '';
  const el = document.createElement('span');
  el.className = `ico ${klasse}`.trim();
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${pfad}"/></svg>`;
  return el;
}

let toastZeit = 0;
/** Kurze Meldung unten. Mit `aktion` ({ text, fn }) bekommt sie einen Knopf, zum Beispiel "Rückgängig". */
export function toast(text, aktion) {
  let t = document.getElementById('toast');
  if (!t) {
    t = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(t);
  }
  t.replaceChildren(h('span', { text }));
  t.classList.toggle('mit-aktion', !!aktion);
  if (aktion) {
    t.append(h('button', {
      type: 'button', class: 'toast-knopf', text: aktion.text,
      onclick: () => { t.classList.remove('sichtbar'); aktion.fn(); },
    }));
  }
  t.classList.add('sichtbar');
  clearTimeout(toastZeit);
  toastZeit = setTimeout(() => t.classList.remove('sichtbar'), aktion ? 8000 : 3800);
}

/**
 * Dialog. knoepfe: [{ text, art: 'primaer'|'gefahr'|'', wert, pruefen? }].
 * inhalt darf ein Knoten sein oder eine Funktion (beende) => Knoten; beende(wert) schliesst den Dialog mit einem Wert.
 * Gibt den Wert des gedrueckten Knopfes zurueck, sonst `abbruch` (Standard null).
 */
export function dialog({ titel, inhalt, knoepfe, abbruch = null, klasse = '' }) {
  return new Promise((fertig) => {
    let ergebnis = abbruch;
    let erledigt = false;
    const d = h('dialog', { class: `dlg ${klasse}`.trim(), 'aria-label': titel });
    // Nicht nur auf das close-Ereignis warten: wir beenden direkt, das Ereignis (Esc-Taste) faengt den Rest ab.
    const beenden = () => { if (erledigt) return; erledigt = true; d.remove(); fertig(ergebnis); };
    const beende = (wert) => { ergebnis = wert; d.close(); beenden(); };
    const liste = knoepfe || [{ text: 'OK', art: 'primaer', wert: true }];
    d.append(
      h('h2', { class: 'dlg-titel', text: titel }),
      h('div', { class: 'dlg-inhalt' }, typeof inhalt === 'function' ? inhalt(beende) : inhalt),
      liste.length ? h('div', { class: 'dlg-fuss' }, liste.map((k) => h('button', {
        type: 'button',
        class: `knopf ${k.art || ''}`.trim(),
        text: k.text,
        onclick: () => {
          if (k.pruefen && !k.pruefen()) return;
          beende(typeof k.wert === 'function' ? k.wert() : k.wert);
        },
      }))) : null,
    );
    d.addEventListener('close', beenden);
    document.body.append(d);
    d.showModal();
  });
}

export function bestaetigen(titel, text, okText = 'OK', gefahr = false) {
  return dialog({
    titel,
    inhalt: h('p', { text }),
    knoepfe: [
      { text: 'Abbrechen', wert: false },
      { text: okText, art: gefahr ? 'gefahr' : 'primaer', wert: true },
    ],
    abbruch: false,
  });
}

export function hinweis(titel, text) {
  return dialog({ titel, inhalt: h('p', { text }), knoepfe: [{ text: 'OK', art: 'primaer', wert: true }] });
}

/** Einzeiliges Eingabefeld im Dialog. Gibt den Text zurueck oder null. */
export function eingabe(titel, beschriftung, start = '', { okText = 'OK', modus = 'text', maxlaenge = 100 } = {}) {
  const feld = h('input', { type: 'text', value: start, inputmode: modus, autocomplete: 'off', 'aria-label': beschriftung, maxlength: String(maxlaenge) });
  const kasten = h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: beschriftung }), feld);
  const p = dialog({
    titel,
    inhalt: kasten,
    knoepfe: [
      { text: 'Abbrechen', wert: null },
      { text: okText, art: 'primaer', wert: () => feld.value.trim() },
    ],
  });
  setTimeout(() => { feld.focus(); feld.select(); }, 30);
  feld.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); kasten.closest('dialog')?.querySelector('.primaer')?.click(); }
  });
  return p;
}

/** Auswahlblatt: Liste von Eintraegen [{ text, symbol, aktion, gefahr }] */
export function blatt(titel, eintraege) {
  return new Promise((fertig) => {
    let erledigt = false;
    const d = h('dialog', { class: 'dlg blatt', 'aria-label': titel });
    const beenden = (aktion) => { if (erledigt) return; erledigt = true; d.remove(); fertig(); if (aktion) setTimeout(aktion, 0); };
    d.append(
      h('h2', { class: 'dlg-titel', text: titel }),
      h('div', { class: 'blatt-liste' }, eintraege.filter(Boolean).map((e) => h('button', {
        type: 'button',
        class: `blatt-zeile ${e.gefahr ? 'gefahr-text' : ''}`.trim(),
        onclick: () => { d.close(); beenden(e.aktion); },
      }, e.symbol ? icon(e.symbol) : null, h('span', { text: e.text })))),
      h('div', { class: 'dlg-fuss' }, h('button', { type: 'button', class: 'knopf', text: 'Schließen', onclick: () => { d.close(); beenden(); } })),
    );
    d.addEventListener('close', () => beenden());
    document.body.append(d);
    d.showModal();
  });
}

export function groesse(bytes) {
  if (bytes == null) return 'unbekannt';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2).replace('.', ',')} GB`;
}

/** Datei auf dem Geraet speichern (Download). */
export function speichereDatei(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, class: 'versteckt' });
  document.body.append(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}

/** Runder Symbol-Knopf (44 x 44) mit Beschriftung fuer Screenreader und Tooltip. */
export function knopfIcon(name, label, aktion) {
  return h('button', { type: 'button', class: 'icon-knopf', 'aria-label': label, title: label, onclick: aktion }, icon(name));
}
