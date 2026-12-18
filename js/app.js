// Folio: Ablauf und Ansichten. Rechnen steckt in rechnen.js und auswertung.js, Speichern in speicher.js,
// Karten in dashboard.js, die Rechnungsmaske in editor.js, Sicherung und Uebertragung in uebertragung.js.

import * as S from './speicher.js';
import * as Z from './zugang.js';
import {
  heuteIso, datumAnzeigen, faelligeWiederholungen, rechnungSummen, baumSummen, saetzeSortiert, kinderVon,
  nachkommenIds, pfadNamen, neueRechnung, kopieVon, pruefeRechnung, pruefeKnoten, neuerKnoten,
  darfKnotenVerschieben, bereinigeBaum, formatEuro, neueId,
} from './rechnen.js';
import { kennzahlen, monatsReihe, anstehend, summeAnstehend, topLaeden, MONATE_LANG } from './auswertung.js';
import { ORDNER_SYMBOLE, ORDNER_FARBEN } from './symbole.js';
import { h, icon, toast, dialog, bestaetigen, blatt, groesse, speichereDatei, knopfIcon } from './ui.js';
import { logoAufbereiten } from './foto.js';
import { berichtPdf, berichtCsv, dateiName } from './export.js';
import { state, thumbBild, vergissThumb, ordnerIcon } from './zustand.js';
import { kennzahlenReihe, verlaufKarte, anstehendKarte, steuerKarte, laedenKarte } from './dashboard.js';
import { erzeugeEditor } from './editor.js';
import { uebertragen, sicherungErstellen, empfangen } from './uebertragung.js';

const wurzel = document.getElementById('app');
const euro = formatEuro;
const MIME = 'application/x-folio';
const KANN_ZIEHEN = matchMedia('(hover: hover) and (pointer: fine)').matches;

let routeNr = 0;
let installAngebot = null;
let ansicht = { key: '', suche: '', sortierung: 'datum-ab', limit: 40, auswahl: null };
let ziehen = null; // { typ: 'r' | 'o', ids: [] } waehrend des Ziehens
let baumOffen = new Set();
try { baumOffen = new Set(JSON.parse(localStorage.getItem('bb_baum') || '[]')); } catch { /* egal */ }

// ---------- Start ----------

function swRegistrieren() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch(() => { /* ohne Service Worker geht es auch, nur nicht offline */ });
}

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installAngebot = e; });

async function boot() {
  swRegistrieren();
  if (!Z.istEntsperrt()) { zeigeTor(); return; }
  await starte();
}

function zeigeTor() {
  const code = h('input', {
    type: 'text', id: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    maxlength: '24', placeholder: 'XXXX-XXXX-XXXX', 'aria-label': 'Zugangscode',
  });
  const merken = h('input', { type: 'checkbox', id: 'merken', checked: true });
  const fehler = h('p', { class: 'fehler', role: 'alert' });
  const knopf = h('button', { type: 'submit', class: 'knopf primaer', text: 'Öffnen' });
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      fehler.textContent = '';
      knopf.disabled = true; knopf.textContent = 'Prüfe …';
      try {
        const res = await Z.pruefen(code.value);
        if (res.ok) {
          Z.merken(merken.checked);
          wurzel.replaceChildren();
          await starte();
          return;
        }
        fehler.textContent = res.warten > 0 ? `Zu viele Versuche. Bitte ${res.warten} Sekunden warten.` : 'Der Code stimmt nicht.';
      } catch {
        fehler.textContent = 'Die Prüfung ging nicht. Bitte die Seite über https öffnen.';
      }
      knopf.disabled = false; knopf.textContent = 'Öffnen';
      code.focus();
    },
  },
  h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Zugangscode' }), code),
  h('label', { class: 'haken' }, merken, h('span', { text: 'Auf diesem Gerät angemeldet bleiben' })),
  fehler, knopf);
  wurzel.replaceChildren(h('main', { class: 'tor' }, h('div', { class: 'tor-karte' },
    h('img', { src: 'icons/icon.svg', alt: '', width: '48', height: '48' }),
    h('h1', { text: 'Folio' }),
    h('p', { text: 'Rechnungen sammeln, ordnen und mitrechnen. Alles bleibt auf diesem Gerät.' }),
    form)));
  code.focus();
}

function zeigeFehlerSeite(text) {
  wurzel.replaceChildren(h('main', { class: 'tor' }, h('div', { class: 'tor-karte' },
    h('h1', { text: 'Das geht nicht' }), h('p', { text }))));
}

async function starte() {
  try { await S.oeffnen(); } catch (err) { zeigeFehlerSeite(err.message); return; }
  const [k, r, m] = await Promise.all([S.alle('knoten'), S.alle('rechnungen'), S.metaLesen()]);
  state.knoten = new Map(k.map(pruefeKnoten).filter(Boolean).map((x) => [x.id, x]));
  state.rechnungen = new Map(r.map(pruefeRechnung).filter(Boolean).map((x) => [x.id, x]));
  state.meta = m;
  const repariert = bereinigeBaum(state.knoten);
  if (repariert.length) await S.setzen('knoten', repariert);
  const neu = await erzeugeWiederholungen();
  S.dauerhaftAnfragen();
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') editorApi.speichernJetzt(); });
  window.addEventListener('pagehide', () => { editorApi.speichernJetzt(); });
  ziehenAnmelden();
  await route();
  if (neu) toast(neu === 1 ? 'Eine wiederkehrende Rechnung wurde neu angelegt.' : `${neu} wiederkehrende Rechnungen wurden neu angelegt.`);
}

// ---------- Wiederholungen ----------

async function erzeugeWiederholungen(nurId) {
  const heute = heuteIso();
  const neu = [];
  const geaendert = [];
  for (const r of state.rechnungen.values()) {
    if (!r.rec || (nurId && r.id !== nurId)) continue;
    const faellig = faelligeWiederholungen(r.rec, r.datum, heute);
    if (!faellig.length) continue;
    for (const f of faellig) neu.push(kopieVon(r, f.datum, { recOf: r.id, recK: f.k }));
    r.rec.next = faellig[faellig.length - 1].k + 1;
    geaendert.push(r);
  }
  if (neu.length || geaendert.length) {
    await S.setzen('rechnungen', [...neu, ...geaendert]);
    neu.forEach((n) => state.rechnungen.set(n.id, n));
  }
  return neu.length;
}

// ---------- Rahmen: Seitenleiste (Desktop), Kopf, Inhalt, untere Leiste (Handy) ----------

const editorApi = erzeugeEditor({ seite: (o) => seite(o), erzeugeWiederholungen });

function speichereBaumOffen() {
  try { localStorage.setItem('bb_baum', JSON.stringify([...baumOffen])); } catch { /* egal */ }
}

function vorfahren(id) {
  const s = new Set();
  let k = id ? state.knoten.get(id) : null;
  while (k && k.parentId && !s.has(k.parentId)) { s.add(k.parentId); k = state.knoten.get(k.parentId); }
  return s;
}

function seitenleiste(aktiv) {
  const { gesamt, nach } = baumSummen(state.knoten, state.rechnungen.values());
  const eingang = [...state.rechnungen.values()].filter((r) => !r.ordnerId || !state.knoten.has(r.ordnerId)).length;
  const offenPflicht = vorfahren(aktiv);

  const baumKnoten = (k) => {
    const kinder = kinderVon(state.knoten, k.id);
    const offen = baumOffen.has(k.id) || offenPflicht.has(k.id);
    const s = nach.get(k.id);
    return h('li', {},
      h('div', { class: `baum-zeile${aktiv === k.id ? ' aktiv' : ''}`, 'data-ziel': k.id, 'data-ziehen': KANN_ZIEHEN ? 'o' : null, 'data-id': k.id, draggable: KANN_ZIEHEN ? 'true' : null },
        kinder.length
          ? h('button', {
            type: 'button', class: `baum-pfeil${offen ? ' offen' : ''}`, 'aria-label': `${k.name} ${offen ? 'einklappen' : 'aufklappen'}`, 'aria-expanded': String(offen),
            onclick: () => { if (baumOffen.has(k.id)) baumOffen.delete(k.id); else baumOffen.add(k.id); speichereBaumOffen(); zeichneNeu(); },
          }, icon('weiter'))
          : h('span', { class: 'baum-pfeil leer' }),
        h('a', { class: 'baum-link', href: `#/o/${k.id}`, 'aria-current': aktiv === k.id ? 'page' : null },
          ordnerIcon(k, 'klein'), h('span', { class: 'baum-name', text: k.name }), h('span', { class: 'baum-summe', text: s && s.count ? euro(s.brutto) : '' }))),
      offen && kinder.length ? h('ul', { class: 'baum' }, kinder.map(baumKnoten)) : null);
  };
  const oben = kinderVon(state.knoten, null);

  return h('aside', { class: 'seitenleiste', 'aria-label': 'Navigation' },
    h('a', { class: 'sl-marke', href: '#/' }, h('img', { src: 'icons/icon.svg', alt: '', width: '30', height: '30' }), h('span', { translate: 'no', text: 'Folio' })),
    h('nav', { class: 'sl-nav' },
      h('a', { class: `baum-link sl-haupt${aktiv === 'root' ? ' aktiv' : ''}`, href: '#/', 'data-ziel': 'root', 'aria-current': aktiv === 'root' ? 'page' : null },
        ordnerIcon(null, 'klein'), h('span', { class: 'baum-name', text: 'Übersicht' }), h('span', { class: 'baum-summe', text: gesamt.count ? euro(gesamt.brutto) : '' })),
      h('a', { class: `baum-link sl-haupt${aktiv === 'eingang' ? ' aktiv' : ''}`, href: '#/eingang', 'data-ziel': 'root', 'aria-current': aktiv === 'eingang' ? 'page' : null },
        h('span', { class: 'ordner-icon klein', 'data-farbe': 'ocker' }, icon('eingang')), h('span', { class: 'baum-name', text: 'Eingang' }),
        eingang ? h('span', { class: 'sl-zaehler', text: String(eingang) }) : null),
      h('div', { class: 'sl-kopf' }, h('span', { text: 'Projekte' }),
        h('button', { type: 'button', class: 'sl-plus', 'aria-label': 'Neues Projekt', title: 'Neues Projekt', onclick: () => neuerKnotenAnlegen(null) }, icon('plus'))),
      oben.length ? h('ul', { class: 'baum' }, oben.map(baumKnoten)) : h('p', { class: 'sl-leer', text: 'Noch kein Projekt.' })),
    h('div', { class: 'sl-fuss' },
      h('button', { type: 'button', class: 'sl-knopf', onclick: uebertragen }, icon('teilen'), 'Auf anderes Gerät übertragen'),
      h('button', { type: 'button', class: 'sl-knopf', onclick: () => empfangen(zeichneNeu) }, icon('hoch'), 'Von anderem Gerät empfangen'),
      h('button', { type: 'button', class: 'sl-knopf', onclick: sicherungErstellen }, icon('herunter'), 'Sicherung erstellen'),
      h('button', { type: 'button', class: 'sl-knopf', onclick: () => menue(null) }, icon('mehr'), 'Mehr …')));
}

/**
 * Zeichnet die ganze Seite. Optionen: titel, titelIcon, untertitel, zurueck (Link), aktionen (Knoepfe im Kopf),
 * desktopAktion (Hauptknopf im Kopf, nur Desktop), krumen, inhalt, leiste (Knoepfe unten, nur Handy), leisteImmer, aktiv.
 */
function seite(o) {
  const leiste = o.leiste
    ? h('div', { class: `leiste${o.leisteImmer ? ' immer' : ''}` }, h('div', { class: 'leiste-innen' }, o.leiste))
    : null;
  const haupt = h('div', { class: 'haupt' },
    h('header', { class: 'kopf' }, h('div', { class: 'kopf-innen' },
      o.zurueck
        ? h('a', { class: 'icon-knopf', href: o.zurueck, 'aria-label': 'Zurück' }, icon('zurueck'))
        : h('span', { class: 'marke' }, h('img', { src: 'icons/icon.svg', alt: '', width: '28', height: '28' })),
      o.titelIcon || null,
      h('div', { class: 'kopf-titelblock' },
        h('h1', { class: 'kopf-titel', text: o.titel }),
        o.untertitel ? h('p', { class: 'kopf-unter', text: o.untertitel }) : null),
      h('div', { class: 'kopf-aktionen' }, o.aktionen || null, o.desktopAktion ? h('span', { class: 'nur-desktop' }, o.desktopAktion) : null))),
    h('main', { class: 'inhalt', id: 'inhalt', tabindex: '-1' }, o.krumen || null, o.inhalt),
    leiste);
  const skip = h('a', { class: 'skip-link', href: '#inhalt', onclick: (e) => { e.preventDefault(); document.getElementById('inhalt')?.focus(); }, text: 'Zum Inhalt springen' });
  wurzel.replaceChildren(h('div', { class: 'huelle' }, skip, seitenleiste(o.aktiv), haupt));
  return haupt;
}

// ---------- Weiterleitung ----------

function hashTeile() {
  const [, typ, id] = (location.hash.replace(/^#/, '') || '/').split('/');
  return { typ, id };
}

function zeigeAnsicht() {
  const { typ, id } = hashTeile();
  const key = `${typ || ''}:${id || ''}`;
  if (ansicht.key !== key) ansicht = { key, suche: '', sortierung: 'datum-ab', limit: 40, auswahl: null };
  if (typ === 'o' && state.knoten.has(id)) zeigeUebersicht(id);
  else if (typ === 'eingang') zeigeUebersicht(null, 'eingang');
  else if (typ === 'r' && (state.rechnungen.has(id) || state.entwuerfe.has(id))) editorApi.zeigeEditor(id);
  else if (typ === 'neu') {
    const r = neueRechnung(state.knoten.has(id) ? id : null, Number.isFinite(state.meta.letzterSatz) ? state.meta.letzterSatz : 20);
    state.entwuerfe.set(r.id, r);
    history.replaceState(null, '', `#/r/${r.id}`);
    editorApi.zeigeEditor(r.id);
  } else {
    if (location.hash && location.hash !== '#/') history.replaceState(null, '', '#/');
    zeigeUebersicht(null);
  }
}

async function route() {
  const nr = ++routeNr;
  if (editorApi.offen()) await editorApi.verlasseEditor();
  if (nr !== routeNr) return;
  zeigeAnsicht();
  window.scrollTo(0, 0);
}

/** Dieselbe Ansicht neu zeichnen (nach Aenderungen), ohne nach oben zu springen. */
function zeichneNeu() {
  const y = window.scrollY;
  zeigeAnsicht();
  window.scrollTo(0, y);
}

// ---------- Teile der Uebersicht ----------

function wiederholungsMarke(r) {
  if (!r.rec && !r.recOf) return null;
  return h('span', { class: 'chip' }, icon('wiederholen'), r.rec ? ({ woechentlich: 'Jede Woche', monatlich: 'Jeden Monat', quartal: 'Jedes Quartal', jaehrlich: 'Jedes Jahr' })[r.rec.every] : 'wiederkehrend');
}

function rechnungsZeile(r) {
  const s = rechnungSummen(r);
  const pfad = pfadNamen(state.knoten, r.ordnerId).join(' / ') || 'Eingang';
  const gewaehlt = ansicht.auswahl?.has(r.id);
  const neben = [r.nummer ? `Nr. ${r.nummer}` : '', datumAnzeigen(r.datum), pfad].filter(Boolean).join(' · ');
  return h('a', {
    class: `rzeile${gewaehlt ? ' gewaehlt' : ''}`, href: `#/r/${r.id}`, 'data-id': r.id,
    'data-ziehen': KANN_ZIEHEN ? 'r' : null, draggable: KANN_ZIEHEN ? 'true' : null,
    'aria-selected': ansicht.auswahl ? String(!!gewaehlt) : null,
  },
  ansicht.auswahl ? h('span', { class: `rz-haken${gewaehlt ? ' an' : ''}`, 'aria-hidden': 'true' }, gewaehlt ? icon('haken') : null) : null,
  h('span', { class: 'mini' }, r.fotoIds.length ? thumbBild(r.fotoIds[0]) : icon('beleg')),
  h('div', { class: 'rz-haupt' },
    h('div', { class: 'zeile-titel', text: r.laden || '(ohne Laden)' }),
    h('div', { class: 'zeile-neben rz-neben-mobil', text: neben }),
    h('div', { class: 'zeile-neben rz-neben-desktop', text: r.nummer ? `Nr. ${r.nummer}` : 'ohne Nummer' }),
    wiederholungsMarke(r)),
  h('span', { class: 'rz-datum', text: datumAnzeigen(r.datum) }),
  h('span', { class: 'rz-ordner', text: pfad }),
  h('span', { class: 'rz-netto', text: euro(s.netto) }),
  h('span', { class: 'rz-ust', text: euro(s.ust) }),
  h('span', { class: 'rz-brutto' }, euro(s.brutto), h('small', { class: 'rz-ust-mobil', text: s.ust ? `USt ${euro(s.ust)}` : 'ohne USt' })));
}

function kachel(k, s) {
  const unter = kinderVon(state.knoten, k.id).length;
  const teile = [];
  if (unter) teile.push(unter === 1 ? '1 Ordner' : `${unter} Ordner`);
  teile.push(s.count === 1 ? '1 Rechnung' : `${s.count} Rechnungen`);
  return h('div', { class: 'kachel', 'data-ziel': k.id, 'data-ziehen': KANN_ZIEHEN ? 'o' : null, 'data-id': k.id, draggable: KANN_ZIEHEN ? 'true' : null },
    h('a', { class: 'kachel-link', href: `#/o/${k.id}` },
      ordnerIcon(k),
      h('span', { class: 'kachel-name', text: k.name }),
      h('span', { class: 'kachel-neben', text: teile.join(' · ') }),
      h('span', { class: 'kachel-betrag', text: euro(s.brutto) })),
    h('button', { type: 'button', class: 'kachel-menue', 'aria-label': `Menü für ${k.name}`, onclick: () => ordnerMenue(k.id) }, icon('mehr')));
}

function sicherungsBand(anzahl) {
  if (!anzahl) return null;
  const letzte = state.meta.letzteSicherung;
  const tage = letzte ? Math.floor((Date.now() - letzte) / 864e5) : Infinity;
  if (tage < 14) return null;
  return h('div', { class: 'warnband' },
    h('span', { text: letzte ? `Letzte Sicherung vor ${tage} Tagen.` : 'Noch keine Sicherung auf dem Gerät.' }),
    h('button', { type: 'button', class: 'knopf klein', onclick: sicherungErstellen }, 'Jetzt sichern'));
}

function datumLang(heute) {
  const d = new Date(`${heute}T12:00:00`);
  const tage = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  return `${tage[d.getDay()]}, ${d.getDate()}. ${MONATE_LANG[d.getMonth()]} ${d.getFullYear()}`;
}

/** Die Uebersicht: Dashboard fuer "alles" (ordnerId null), fuer ein Projekt oder einen Ordner. modus 'eingang' zeigt nur Unsortiertes. */
function zeigeUebersicht(ordnerId, modus) {
  const heute = heuteIso();
  const alle = [...state.rechnungen.values()];
  const { gesamt, nach } = baumSummen(state.knoten, alle);
  const node = ordnerId ? state.knoten.get(ordnerId) : null;
  const bereichIds = ordnerId ? nachkommenIds(state.knoten, ordnerId) : null;
  const unsortiert = (r) => !r.ordnerId || !state.knoten.has(r.ordnerId);
  const imBereich = modus === 'eingang' ? alle.filter(unsortiert) : alle.filter((r) => !bereichIds || bereichIds.has(r.ordnerId));
  const eingangAnzahl = alle.filter(unsortiert).length;
  const summe = modus === 'eingang' ? imBereich.reduce((a, r) => { const s = rechnungSummen(r); a.brutto += s.brutto; a.count += 1; return a; }, { brutto: 0, count: 0 }) : (node ? nach.get(ordnerId) : gesamt);
  const kinder = modus === 'eingang' ? kinderVon(state.knoten, null) : kinderVon(state.knoten, ordnerId);
  const pfad = ordnerId ? pfadNamen(state.knoten, ordnerId) : [];
  const kindWort = pfad.length === 0 ? 'Projekt' : 'Ordner';

  // --- Brotkrumen ---
  let krumen = null;
  if (node) {
    const kette = [];
    let id = node.parentId;
    while (id && state.knoten.has(id)) { kette.unshift(state.knoten.get(id)); id = state.knoten.get(id).parentId; }
    krumen = h('nav', { class: 'krumen', 'aria-label': 'Pfad' },
      h('a', { href: '#/', 'data-ziel': 'root', text: 'Übersicht' }),
      kette.flatMap((k) => ['›', h('a', { href: `#/o/${k.id}`, 'data-ziel': k.id, text: k.name })]),
      '›', h('span', { 'aria-current': 'page', text: node.name }));
  }

  // --- Kacheln: Projekte bzw. Unterordner ---
  const kacheln = (kinder.length || modus !== 'eingang') ? h('section', { class: 'd-ordner' },
    h('div', { class: 'abschnitt-kopf' }, h('span', { text: pfad.length === 0 ? 'Projekte' : 'Ordner' }), h('span', { text: kinder.length ? String(kinder.length) : '' })),
    h('div', { class: 'kacheln' },
      kinder.map((k) => kachel(k, nach.get(k.id))),
      modus === 'eingang' ? null : h('button', { type: 'button', class: 'kachel kachel-neu', onclick: () => neuerKnotenAnlegen(ordnerId) }, icon('plus'), h('span', { text: kindWort === 'Projekt' ? 'Neues Projekt' : 'Neuer Ordner' })))) : null;

  // --- Rechnungsliste mit Suche, Sortierung, Auswahl ---
  const listenKoerper = h('div', { class: 'rliste' });
  const leisteInnen = h('div', { class: 'leiste-innen' });
  const leiste = h('div', { class: 'leiste immer-nur-auswahl' }, leisteInnen);
  let sichtbar = [];

  const sortiere = (liste) => {
    const f = ansicht.sortierung;
    const bet = (r) => rechnungSummen(r).brutto;
    return liste.sort((a, b) => {
      if (f === 'datum-auf') return a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.erstellt - b.erstellt;
      if (f === 'betrag-ab') return bet(b) - bet(a);
      if (f === 'laden') return (a.laden || '~').localeCompare(b.laden || '~', 'de') || (a.datum < b.datum ? 1 : -1);
      return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : b.erstellt - a.erstellt;
    });
  };

  const zaehlerText = h('span', { class: 'rl-zaehler' });
  const fuelleListe = () => {
    const q = ansicht.suche.trim().toLowerCase();
    let liste = imBereich;
    if (q) liste = liste.filter((r) => [r.laden, r.nummer, r.notiz, datumAnzeigen(r.datum), pfadNamen(state.knoten, r.ordnerId).join(' ')].join(' ').toLowerCase().includes(q));
    liste = sortiere(liste.slice());
    sichtbar = liste;
    zaehlerText.textContent = q ? `${liste.length} von ${imBereich.length}` : String(imBereich.length);
    const zeilen = liste.slice(0, ansicht.limit).map(rechnungsZeile);
    if (!liste.length) {
      listenKoerper.replaceChildren(h('div', { class: 'leer' },
        h('strong', { text: q ? 'Nichts gefunden.' : (modus === 'eingang' ? 'Der Eingang ist leer.' : 'Noch keine Rechnungen.') }),
        h('span', { text: q ? 'Probier einen anderen Suchbegriff.' : (modus === 'eingang' ? 'Alle Rechnungen liegen in einem Ordner.' : 'Fotografiere die erste Rechnung mit „Neue Rechnung“.') })));
      return;
    }
    listenKoerper.replaceChildren(...[
      h('div', { class: 'rz-kopf', 'aria-hidden': 'true' },
        h('span', { class: 'rz-k-laden', text: 'Rechnung' }), h('span', { class: 'rz-k-datum', text: 'Datum' }), h('span', { class: 'rz-k-ordner', text: 'Ordner' }),
        h('span', { class: 'rz-k-zahl rz-k-netto', text: 'Netto' }), h('span', { class: 'rz-k-zahl rz-k-ust', text: 'USt' }), h('span', { class: 'rz-k-zahl', text: 'Brutto' })),
      ...zeilen,
      liste.length > ansicht.limit ? h('button', { type: 'button', class: 'knopf mehr-knopf', onclick: () => { ansicht.limit += 60; fuelleListe(); } }, `Mehr anzeigen (${liste.length - ansicht.limit})`) : null,
    ].filter(Boolean));
  };

  const fuelleLeiste = () => {
    const a = ansicht.auswahl;
    leiste.classList.toggle('aktiv', !!a);
    if (!a) { leisteInnen.replaceChildren(); return; }
    leisteInnen.replaceChildren(
      h('span', { class: 'auswahl-zahl', text: a.size === 1 ? '1 ausgewählt' : `${a.size} ausgewählt` }),
      h('button', { type: 'button', class: 'knopf klein', onclick: () => { sichtbar.forEach((r) => a.add(r.id)); aktualisiere(); } }, 'Alle'),
      h('button', { type: 'button', class: 'knopf primaer klein', disabled: !a.size, onclick: auswahlVerschieben }, icon('verschieben'), a.size ? `Verschieben (${a.size})` : 'Verschieben'),
      h('button', { type: 'button', class: 'knopf gefahr klein', disabled: !a.size, 'aria-label': 'Ausgewählte löschen', title: 'Ausgewählte löschen', onclick: auswahlLoeschen }, icon('papierkorb')),
      h('button', { type: 'button', class: 'knopf klein', 'aria-label': 'Auswahl beenden', title: 'Auswahl beenden', onclick: () => { ansicht.auswahl = null; aktualisiere(); } }, icon('zu'), h('span', { class: 'nur-breit', text: 'Fertig' })));
  };
  const aktualisiere = () => {
    listenKoerper.classList.toggle('auswahl', !!ansicht.auswahl);
    fuelleListe(); fuelleLeiste();
    auswahlKnopf.setAttribute('aria-pressed', String(!!ansicht.auswahl));
  };

  const auswahlKnopf = h('button', {
    type: 'button', class: 'knopf klein', 'aria-pressed': String(!!ansicht.auswahl),
    onclick: () => { ansicht.auswahl = ansicht.auswahl ? null : new Set(); aktualisiere(); },
  }, icon('auswaehlen'), 'Auswählen');

  // Klick auf eine Zeile im Auswahlmodus: markieren statt oeffnen
  listenKoerper.addEventListener('click', (e) => {
    if (!ansicht.auswahl) return;
    const z = e.target.closest('.rzeile');
    if (!z) return;
    e.preventDefault();
    const id = z.dataset.id;
    if (ansicht.auswahl.has(id)) ansicht.auswahl.delete(id); else ansicht.auswahl.add(id);
    // Nur diese Zeile umschalten, die Liste bleibt stehen (kein Flackern, Bildlauf bleibt)
    const an = ansicht.auswahl.has(id);
    z.classList.toggle('gewaehlt', an);
    z.setAttribute('aria-selected', String(an));
    const haken = z.querySelector('.rz-haken');
    if (haken) { haken.classList.toggle('an', an); haken.replaceChildren(...(an ? [icon('haken')] : [])); }
    fuelleLeiste();
  });

  async function auswahlVerschieben() {
    const ziel = await ordnerWaehlen({ titel: `${ansicht.auswahl.size === 1 ? 'Rechnung' : `${ansicht.auswahl.size} Rechnungen`} verschieben nach`, mitEingang: true });
    if (ziel === 'abbruch') return;
    const ids = [...ansicht.auswahl];
    ansicht.auswahl = null;
    await verschiebeRechnungen(ids, ziel);
  }

  async function auswahlLoeschen() {
    const ids = [...ansicht.auswahl];
    if (!(await bestaetigen('Rechnungen löschen?', `${ids.length} ${ids.length === 1 ? 'Rechnung wird' : 'Rechnungen werden'} samt Fotos endgültig gelöscht.`, 'Löschen', true))) return;
    const rs = ids.map((id) => state.rechnungen.get(id)).filter(Boolean);
    await S.loeschen('fotos', rs.flatMap((r) => r.fotoIds));
    await S.loeschen('rechnungen', rs.map((r) => r.id));
    rs.forEach((r) => { r.fotoIds.forEach(vergissThumb); state.rechnungen.delete(r.id); });
    ansicht.auswahl = null;
    toast('Gelöscht.');
    zeichneNeu();
  }

  const suchfeld = h('input', {
    type: 'search', class: 'rl-suche', placeholder: 'Suchen: Laden, Nummer, Notiz …', 'aria-label': 'Rechnungen suchen', value: ansicht.suche, autocomplete: 'off',
    oninput: (e) => { ansicht.suche = e.target.value; ansicht.limit = 40; fuelleListe(); },
  });
  const sortierung = h('select', {
    class: 'rl-sort', 'aria-label': 'Sortierung',
    onchange: (e) => { ansicht.sortierung = e.target.value; fuelleListe(); },
  }, [['datum-ab', 'Neueste zuerst'], ['datum-auf', 'Älteste zuerst'], ['betrag-ab', 'Höchster Betrag'], ['laden', 'Nach Laden']].map(([w, t]) => h('option', { value: w, text: t, selected: ansicht.sortierung === w })));

  const liste = h('section', { class: 'd-liste' },
    h('div', { class: 'abschnitt-kopf' }, h('span', { text: modus === 'eingang' ? 'Rechnungen im Eingang' : 'Rechnungen' }), zaehlerText),
    h('div', { class: 'rl-leiste' },
      h('div', { class: 'suche' }, icon('suche'), suchfeld),
      sortierung,
      auswahlKnopf),
    listenKoerper);

  // --- Dashboard-Karten ---
  const teile = [];
  if (modus === 'eingang') {
    teile.push(h('div', { class: 'hinweis-karte' }, icon('info'),
      h('p', { text: KANN_ZIEHEN ? 'Hier liegen Rechnungen ohne Ordner. Ziehe sie auf einen Ordner (links oder in den Kacheln), oder wähle sie aus und tippe auf „Verschieben“.' : 'Hier liegen Rechnungen ohne Ordner. Tippe auf „Auswählen“, markiere die Rechnungen und tippe dann auf „Verschieben“.' })));
    if (kacheln) teile.push(kacheln);
    teile.push(liste);
  } else {
    const k = kennzahlen(imBereich, heute);
    const kp = kennzahlenReihe({ k, eingang: ordnerId ? null : eingangAnzahl });
    const aus = anstehend(imBereich, heute, 90);
    teile.push(kp, kacheln,
      anstehendKarte({ liste: aus, summe30: summeAnstehend(aus, heute, 30), heute }),
      verlaufKarte(monatsReihe(imBereich, heute, 12)),
      steuerKarte(k.gesamt, saetzeSortiert(k.gesamt)),
      laedenKarte(topLaeden(imBereich, 5)),
      liste);
  }

  const aktionen = [knopfIcon('herunter', 'Exportieren (PDF, Excel)', () => exportDialog(ordnerId)), knopfIcon('mehr', 'Menü', () => menue(ordnerId))];
  seite({
    titel: modus === 'eingang' ? 'Eingang' : (node ? node.name : 'Übersicht'),
    titelIcon: modus === 'eingang' ? h('span', { class: 'ordner-icon', 'data-farbe': 'ocker' }, icon('eingang')) : (node ? ordnerIcon(node) : null),
    untertitel: modus === 'eingang' ? `${imBereich.length} ohne Ordner` : (node ? pfad.join(' / ') : datumLang(heute)),
    zurueck: node ? (node.parentId && state.knoten.has(node.parentId) ? `#/o/${node.parentId}` : '#/') : (modus === 'eingang' ? '#/' : null),
    aktiv: modus === 'eingang' ? 'eingang' : (node ? ordnerId : 'root'),
    aktionen,
    desktopAktion: h('a', { class: 'knopf primaer', href: `#/neu/${ordnerId || '0'}` }, icon('kamera'), 'Neue Rechnung'),
    krumen,
    inhalt: h('div', { class: `dash${modus === 'eingang' ? ' dash-eingang' : ''}` }, !ordnerId && modus !== 'eingang' ? sicherungsBand(alle.length) : null, teile),
    leiste: [
      h('button', { type: 'button', class: 'knopf', onclick: () => neuerKnotenAnlegen(modus === 'eingang' ? null : ordnerId) }, icon('plus'), kindWort),
      h('a', { class: 'knopf primaer', href: `#/neu/${ordnerId || '0'}` }, icon('kamera'), 'Neue Rechnung'),
    ],
  });
  // Auswahlleiste: eigene, zweite untere Leiste, die nur im Auswahlmodus erscheint (auch am Desktop)
  document.querySelector('.haupt').append(leiste);
  aktualisiere();
}

// ---------- Ordner anlegen, bearbeiten, verschieben, loeschen ----------

/** Dialog fuer Name, Symbol, Farbe und eigenes Bild. Gibt { name, symbol, farbe, logo } oder null zurueck. */
async function knotenDialog({ k = null, parentId = null }) {
  const eltern = parentId ? state.knoten.get(parentId) : null;
  let symbol = k ? k.symbol : 'ordner';
  let farbe = k ? k.farbe : (eltern ? eltern.farbe : 'gruen');
  let behalteLogo = !!(k && k.logoId);
  let neuesLogo = null;
  let neuesLogoUrl = null;

  const name = h('input', { type: 'text', value: k ? k.name : '', maxlength: '100', autocomplete: 'off', 'aria-label': 'Name', placeholder: parentId ? 'Zum Beispiel Küche' : 'Zum Beispiel Haus' });
  const vorschau = h('div', { class: 'kn-vorschau' });
  const symbolGitter = h('div', { class: 'sym-gitter', role: 'group', 'aria-label': 'Symbol' });
  const farbReihe = h('div', { class: 'farb-reihe', role: 'group', 'aria-label': 'Farbe' });
  const bildZeile = h('div', { class: 'bild-zeile' });
  const datei = h('input', { type: 'file', accept: 'image/*', class: 'versteckt' });

  const bildKnoten = () => {
    if (neuesLogoUrl) return h('img', { src: neuesLogoUrl, alt: '' });
    if (behalteLogo && k?.logoId) return thumbBild(k.logoId);
    return icon(symbol);
  };
  const zeichneVorschau = () => vorschau.replaceChildren(
    h('span', { class: 'ordner-icon gross', 'data-farbe': farbe }, bildKnoten()),
    h('span', { class: 'kn-vorschau-name', text: name.value.trim() || 'Name' }));
  const zeichneSymbole = () => symbolGitter.replaceChildren(...Object.entries(ORDNER_SYMBOLE).map(([key, s]) => h('button', {
    type: 'button', class: 'sym-knopf', 'aria-pressed': String(symbol === key && !neuesLogo && !behalteLogo), 'aria-label': s.name, title: s.name,
    onclick: () => { symbol = key; behalteLogo = false; neuesLogo = null; if (neuesLogoUrl) { URL.revokeObjectURL(neuesLogoUrl); neuesLogoUrl = null; } alles(); },
  }, icon(key))));
  const zeichneFarben = () => farbReihe.replaceChildren(...Object.entries(ORDNER_FARBEN).map(([key, text]) => h('button', {
    type: 'button', class: 'farb-knopf', 'data-farbe': key, 'aria-pressed': String(farbe === key), 'aria-label': text, title: text,
    onclick: () => { farbe = key; alles(); },
  }, farbe === key ? icon('haken') : null)));
  const zeichneBild = () => bildZeile.replaceChildren(...[
    h('button', { type: 'button', class: 'knopf klein', onclick: () => datei.click() }, icon('bild'), neuesLogo || behalteLogo ? 'Anderes Bild wählen' : 'Eigenes Bild wählen'),
    neuesLogo || behalteLogo ? h('button', { type: 'button', class: 'textknopf', text: 'Bild entfernen', onclick: () => { behalteLogo = false; neuesLogo = null; if (neuesLogoUrl) { URL.revokeObjectURL(neuesLogoUrl); neuesLogoUrl = null; } alles(); } }) : null,
  ].filter(Boolean));
  const alles = () => { zeichneVorschau(); zeichneSymbole(); zeichneFarben(); zeichneBild(); };

  datei.addEventListener('change', async () => {
    const f = datei.files[0];
    datei.value = '';
    if (!f) return;
    try {
      neuesLogo = await logoAufbereiten(f);
      if (neuesLogoUrl) URL.revokeObjectURL(neuesLogoUrl);
      neuesLogoUrl = URL.createObjectURL(neuesLogo);
      behalteLogo = false;
      alles();
    } catch (e) { toast(e.message); }
  });
  name.addEventListener('input', zeichneVorschau);
  alles();

  const ergebnis = await dialog({
    titel: k ? 'Ordner bearbeiten' : (parentId ? 'Neuer Ordner' : 'Neues Projekt'),
    klasse: 'knoten-dialog',
    inhalt: [
      vorschau,
      h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Name' }), name),
      h('div', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Symbol' }), symbolGitter),
      h('div', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Farbe' }), farbReihe),
      h('div', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Oder ein eigenes Bild' }), bildZeile, datei),
    ],
    knoepfe: [
      { text: 'Abbrechen', wert: null },
      {
        text: k ? 'Speichern' : 'Anlegen', art: 'primaer',
        pruefen: () => { if (!name.value.trim()) { name.focus(); toast('Bitte einen Namen eingeben.'); return false; } return true; },
        wert: () => ({ name: name.value.trim(), symbol, farbe, behalteLogo, neuesLogo }),
      },
    ],
  });
  if (neuesLogoUrl) URL.revokeObjectURL(neuesLogoUrl);
  return ergebnis;
}

async function logoSpeichern(blob) {
  const id = neueId();
  await S.setzen('fotos', { id, rechnungId: '', blob, vorschau: blob });
  return id;
}

async function neuerKnotenAnlegen(parentId) {
  const erg = await knotenDialog({ parentId });
  if (!erg) return;
  try {
    const k = neuerKnoten({ name: erg.name, parentId, symbol: erg.symbol, farbe: erg.farbe });
    if (erg.neuesLogo) k.logoId = await logoSpeichern(erg.neuesLogo);
    await S.setzen('knoten', k);
    state.knoten.set(k.id, k);
    if (parentId) { baumOffen.add(parentId); speichereBaumOffen(); }
    location.hash = `#/o/${k.id}`;
  } catch (e) { toast(`Nicht gespeichert: ${e.message}`); }
}

async function knotenBearbeiten(id) {
  const k = state.knoten.get(id);
  const erg = await knotenDialog({ k, parentId: k.parentId });
  if (!erg) return;
  try {
    const altesLogo = k.logoId;
    k.name = erg.name.slice(0, 100); k.symbol = erg.symbol; k.farbe = erg.farbe;
    if (erg.neuesLogo) k.logoId = await logoSpeichern(erg.neuesLogo);
    else if (!erg.behalteLogo) k.logoId = null;
    await S.setzen('knoten', k);
    if (altesLogo && altesLogo !== k.logoId) { await S.loeschen('fotos', altesLogo); vergissThumb(altesLogo); }
    zeichneNeu();
  } catch (e) { toast(`Nicht gespeichert: ${e.message}`); }
}

async function knotenLoeschen(id) {
  const k = state.knoten.get(id);
  const ids = nachkommenIds(state.knoten, id);
  const rs = [...state.rechnungen.values()].filter((r) => ids.has(r.ordnerId));
  const fotos = rs.reduce((a, r) => a + r.fotoIds.length, 0);
  const text = `„${k.name}“ mit ${ids.size - 1} Unterordnern, ${rs.length} Rechnungen und ${fotos} Fotos wird endgültig gelöscht. Das lässt sich nicht rückgängig machen.`;
  if (!(await bestaetigen('Wirklich löschen?', text, 'Endgültig löschen', true))) return;
  const logos = [...ids].map((i) => state.knoten.get(i)?.logoId).filter(Boolean);
  await S.loeschen('fotos', [...rs.flatMap((r) => r.fotoIds), ...logos]);
  await S.loeschen('rechnungen', rs.map((r) => r.id));
  await S.loeschen('knoten', [...ids]);
  rs.forEach((r) => { r.fotoIds.forEach(vergissThumb); state.rechnungen.delete(r.id); });
  logos.forEach(vergissThumb);
  ids.forEach((i) => state.knoten.delete(i));
  location.hash = k.parentId && state.knoten.has(k.parentId) ? `#/o/${k.parentId}` : '#/';
  toast('Gelöscht.');
}

/**
 * Ordner aussuchen. Gibt die Ordner-ID zurueck, null fuer "Eingang" bzw. oberste Ebene, oder 'abbruch'.
 * ausschliessen: Ordner-IDs, die nicht gewaehlt werden duerfen (beim Verschieben eines Ordners er selbst und seine Unterordner).
 */
function ordnerWaehlen({ titel, ausschliessen = new Set(), mitEingang = false, obersteEbene = false }) {
  return dialog({
    titel,
    abbruch: 'abbruch',
    inhalt: (beende) => {
      const zeilen = [];
      if (mitEingang) zeilen.push(h('button', { type: 'button', class: 'wahl-zeile', onclick: () => beende(null) }, h('span', { class: 'ordner-icon klein', 'data-farbe': 'ocker' }, icon('eingang')), h('span', { text: 'Eingang (ohne Ordner)' })));
      if (obersteEbene) zeilen.push(h('button', { type: 'button', class: 'wahl-zeile', onclick: () => beende(null) }, ordnerIcon(null, 'klein'), h('span', { text: 'Oberste Ebene (als Projekt)' })));
      const geh = (pid, tiefe) => {
        for (const k of kinderVon(state.knoten, pid)) {
          const gesperrt = ausschliessen.has(k.id);
          const z = h('button', { type: 'button', class: 'wahl-zeile', disabled: gesperrt, onclick: () => beende(k.id) }, ordnerIcon(k, 'klein'), h('span', { text: k.name }));
          z.style.paddingLeft = `${12 + Math.min(tiefe, 6) * 18}px`;
          zeilen.push(z);
          geh(k.id, tiefe + 1);
        }
      };
      geh(null, 0);
      return h('div', { class: 'wahl-liste' }, zeilen.length ? zeilen : h('p', { class: 'leer-klein', text: 'Es gibt noch keine Ordner. Lege zuerst ein Projekt an.' }));
    },
    knoepfe: [{ text: 'Abbrechen', wert: 'abbruch' }],
  });
}

async function verschiebeRechnungen(ids, zielId) {
  const ziel = zielId ? state.knoten.get(zielId) : null;
  if (zielId && !ziel) return;
  const betroffen = ids.map((id) => state.rechnungen.get(id)).filter((r) => r && (r.ordnerId || null) !== (zielId || null));
  if (!betroffen.length) { toast('Die Rechnung liegt schon dort.'); zeichneNeu(); return; }
  const alt = betroffen.map((r) => [r, r.ordnerId || null]);
  betroffen.forEach((r) => { r.ordnerId = zielId || null; r.geaendert = Date.now(); });
  try { await S.setzen('rechnungen', betroffen); } catch (e) { alt.forEach(([r, o]) => { r.ordnerId = o; }); toast(`Nicht verschoben: ${e.message}`); return; }
  if (zielId) { baumOffen.add(zielId); speichereBaumOffen(); }
  zeichneNeu();
  const wohin = ziel ? `„${ziel.name}“` : 'den Eingang';
  toast(`${betroffen.length === 1 ? 'Eine Rechnung' : `${betroffen.length} Rechnungen`} nach ${wohin} verschoben.`, {
    text: 'Rückgängig',
    fn: async () => {
      alt.forEach(([r, o]) => { r.ordnerId = o; r.geaendert = Date.now(); });
      await S.setzen('rechnungen', alt.map(([r]) => r));
      zeichneNeu();
    },
  });
}

async function verschiebeKnoten(id, zielId) {
  const k = state.knoten.get(id);
  if (!k) return;
  if (!darfKnotenVerschieben(state.knoten, id, zielId)) { toast('Ein Ordner kann nicht in sich selbst oder in einen seiner Unterordner.'); return; }
  if ((k.parentId || null) === (zielId || null)) { toast('Der Ordner liegt schon dort.'); return; }
  const alt = k.parentId;
  k.parentId = zielId || null;
  try { await S.setzen('knoten', k); } catch (e) { k.parentId = alt; toast(`Nicht verschoben: ${e.message}`); return; }
  if (zielId) { baumOffen.add(zielId); speichereBaumOffen(); }
  zeichneNeu();
  toast(`„${k.name}“ verschoben.`, {
    text: 'Rückgängig',
    fn: async () => { k.parentId = alt; await S.setzen('knoten', k); zeichneNeu(); },
  });
}

async function knotenVerschiebenDialog(id) {
  const ziel = await ordnerWaehlen({ titel: 'Verschieben nach', ausschliessen: nachkommenIds(state.knoten, id), obersteEbene: true });
  if (ziel === 'abbruch') return;
  await verschiebeKnoten(id, ziel);
}

function ordnerMenue(id) {
  const k = state.knoten.get(id);
  blatt(k.name, [
    { text: 'Bearbeiten (Name, Symbol, Farbe, Bild)', symbol: 'stift', aktion: () => knotenBearbeiten(id) },
    { text: 'Neuer Unterordner', symbol: 'plus', aktion: () => neuerKnotenAnlegen(id) },
    { text: 'Verschieben nach …', symbol: 'verschieben', aktion: () => knotenVerschiebenDialog(id) },
    { text: 'Exportieren', symbol: 'herunter', aktion: () => exportDialog(id) },
    { text: 'Löschen …', symbol: 'papierkorb', gefahr: true, aktion: () => knotenLoeschen(id) },
  ]);
}

// ---------- Ziehen und Ablegen (Maus am Desktop) ----------

function ziehenAnmelden() {
  const ziel = (e) => e.target.closest?.('[data-ziel]');
  const gueltig = (z) => {
    if (!ziehen || !z) return false;
    const id = z.dataset.ziel === 'root' ? null : z.dataset.ziel;
    if (id && !state.knoten.has(id)) return false;
    if (ziehen.typ === 'o') return ziehen.ids.every((i) => darfKnotenVerschieben(state.knoten, i, id));
    return true;
  };
  const aufraeumen = () => {
    document.querySelectorAll('.ziel-aktiv').forEach((el) => el.classList.remove('ziel-aktiv'));
    document.querySelectorAll('.zieht').forEach((el) => el.classList.remove('zieht'));
    document.body.classList.remove('ziehen-aktiv');
    ziehen = null;
  };
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[data-ziehen]');
    if (!el || !e.dataTransfer) return;
    const typ = el.dataset.ziehen;
    let ids = [el.dataset.id];
    if (typ === 'r' && ansicht.auswahl?.has(el.dataset.id)) ids = [...ansicht.auswahl];
    ziehen = { typ, ids };
    e.dataTransfer.setData(MIME, JSON.stringify(ziehen));
    e.dataTransfer.setData('text/plain', typ === 'r' ? `${ids.length} Rechnung(en)` : 'Ordner');
    e.dataTransfer.effectAllowed = 'move';
    el.classList.add('zieht');
    document.body.classList.add('ziehen-aktiv');
  });
  document.addEventListener('dragover', (e) => {
    const z = ziel(e);
    if (!gueltig(z)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!z.classList.contains('ziel-aktiv')) {
      document.querySelectorAll('.ziel-aktiv').forEach((el) => el.classList.remove('ziel-aktiv'));
      z.classList.add('ziel-aktiv');
    }
  });
  document.addEventListener('dragleave', (e) => {
    const z = ziel(e);
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('ziel-aktiv');
  });
  document.addEventListener('drop', async (e) => {
    const z = ziel(e);
    if (!z || !ziehen) { aufraeumen(); return; }
    e.preventDefault();
    const { typ, ids } = ziehen;
    const zielId = z.dataset.ziel === 'root' ? null : z.dataset.ziel;
    const ok = gueltig(z);
    aufraeumen();
    if (!ok) return;
    ansicht.auswahl = null;
    if (typ === 'r') await verschiebeRechnungen(ids, zielId);
    else for (const id of ids) await verschiebeKnoten(id, zielId);
  });
  document.addEventListener('dragend', aufraeumen);
}

// ---------- Menue ----------

function menue(ordnerId) {
  blatt('Menü', [
    ordnerId ? { text: 'Ordner bearbeiten', symbol: 'stift', aktion: () => knotenBearbeiten(ordnerId) } : null,
    ordnerId ? { text: 'Verschieben nach …', symbol: 'verschieben', aktion: () => knotenVerschiebenDialog(ordnerId) } : null,
    ordnerId ? { text: 'Löschen …', symbol: 'papierkorb', gefahr: true, aktion: () => knotenLoeschen(ordnerId) } : null,
    { text: 'Auf anderes Gerät übertragen', symbol: 'teilen', aktion: uebertragen },
    { text: 'Von anderem Gerät empfangen', symbol: 'hoch', aktion: () => empfangen(zeichneNeu) },
    { text: 'Sicherung erstellen', symbol: 'herunter', aktion: sicherungErstellen },
    installAngebot ? { text: 'Als App installieren', symbol: 'plus', aktion: appInstallieren } : null,
    { text: 'Darstellung', symbol: 'bild', aktion: darstellung },
    { text: 'Speicher und Hilfe', symbol: 'beleg', aktion: speicherInfo },
    { text: 'Sperren', symbol: 'schloss', aktion: sperren },
  ]);
}

async function appInstallieren() {
  if (!installAngebot) return;
  installAngebot.prompt();
  await installAngebot.userChoice.catch(() => {});
  installAngebot = null;
}

function sperren() {
  Z.sperren();
  location.hash = '#/';
  location.reload();
}

function darstellung() {
  const setze = (wert) => () => {
    try { if (wert) localStorage.setItem('bb_theme', wert); else localStorage.removeItem('bb_theme'); } catch { /* egal */ }
    if (wert) document.documentElement.setAttribute('data-theme', wert);
    else document.documentElement.removeAttribute('data-theme');
  };
  blatt('Darstellung', [
    { text: 'Wie das Gerät', aktion: setze(null) },
    { text: 'Hell', aktion: setze('light') },
    { text: 'Dunkel', aktion: setze('dark') },
  ]);
}

async function speicherInfo() {
  const st = await S.status();
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const zeilen = [
    h('p', { text: `${state.rechnungen.size} Rechnungen, ${state.knoten.size} Projekte und Ordner.` }),
    h('p', { class: 'hinweis-text', text: `Belegt auf diesem Gerät: ${groesse(st.belegt)}${st.kontingent ? ` von etwa ${groesse(st.kontingent)}` : ''}.` }),
    h('p', { class: 'hinweis-text', text: st.dauerhaft === true ? 'Der Browser darf die Daten nicht von selbst löschen.' : st.dauerhaft === false ? 'Der Browser könnte die Daten bei Platzmangel löschen. Mach regelmäßig eine Sicherung.' : 'Dauerhafte Speicherung: unbekannt.' }),
    h('p', { class: 'hinweis-text', text: 'Alles liegt nur auf diesem Gerät, nichts wird ins Netz geschickt. Geht das Gerät verloren oder werden die Browserdaten gelöscht, sind die Belege weg. Darum: Sicherung erstellen und die Datei an einem zweiten Ort ablegen. Auf ein anderes Gerät kommen die Daten über „Auf anderes Gerät übertragen“, verschlüsselt und ohne Server.' }),
    ios ? h('p', { class: 'hinweis-text', text: 'iPhone: In Safari auf Teilen tippen und „Zum Home-Bildschirm“ wählen, dann läuft das Folio als App.' }) : null,
    h('p', {}, h('button', { type: 'button', class: 'textknopf gefahr-text', text: 'Alle Daten auf diesem Gerät löschen …', onclick: alleDatenLoeschen })),
  ];
  await dialog({ titel: 'Speicher und Hilfe', inhalt: zeilen, knoepfe: [{ text: 'Schließen', art: 'primaer', wert: true }] });
}

async function alleDatenLoeschen() {
  document.querySelector('dialog.dlg')?.close();
  if (!(await bestaetigen('Alles löschen?', 'Alle Projekte, Ordner, Rechnungen und Fotos auf diesem Gerät werden endgültig gelöscht.', 'Alles löschen', true))) return;
  const sicher = await bestaetigen('Ganz sicher?', 'Das lässt sich nicht rückgängig machen. Hast du eine Sicherung?', 'Ja, löschen', true);
  if (!sicher) return;
  await S.leeren(['knoten', 'rechnungen', 'fotos', 'meta']);
  location.hash = '#/';
  location.reload();
}

// ---------- Export ----------

async function fotoBytes(id) {
  const f = await S.holen('fotos', id);
  return f ? new Uint8Array(await f.blob.arrayBuffer()) : null;
}

async function exportDialog(ordnerId) {
  const knoten = state.knoten;
  const ids = ordnerId ? nachkommenIds(knoten, ordnerId) : null;
  const anzahl = [...state.rechnungen.values()].filter((r) => !ids || ids.has(r.ordnerId)).length;
  if (!anzahl) { toast('Hier gibt es noch nichts zu exportieren.'); return; }
  const name = ordnerId ? pfadNamen(knoten, ordnerId).join(' / ') : 'Alle Belege';
  const mitFotos = h('input', { type: 'checkbox' });
  const wahl = await dialog({
    titel: 'Exportieren',
    inhalt: [
      h('p', { text: `${name}: ${anzahl} ${anzahl === 1 ? 'Rechnung' : 'Rechnungen'}, mit allen Unterordnern. PDF und Excel enthalten Netto, Umsatzsteuer und Brutto je Steuersatz.` }),
      h('label', { class: 'haken' }, mitFotos, h('span', { text: 'Belegfotos hinten ans PDF anhängen' })),
    ],
    knoepfe: [
      { text: 'Abbrechen', wert: null },
      { text: 'Excel (CSV)', wert: 'csv' },
      { text: 'PDF', art: 'primaer', wert: 'pdf' },
    ],
  });
  if (!wahl) return;
  const datei = `folio_${dateiName(name)}_${heuteIso()}`;
  try {
    if (wahl === 'csv') {
      speichereDatei(berichtCsv({ knoten, rechnungen: state.rechnungen, bereichId: ordnerId }), `${datei}.csv`);
    } else {
      toast('PDF wird erstellt …');
      const blob = await berichtPdf({ knoten, rechnungen: state.rechnungen, bereichId: ordnerId, mitFotos: mitFotos.checked, holeFoto: fotoBytes });
      speichereDatei(blob, `${datei}.pdf`);
    }
    toast('Fertig. Die Datei liegt bei den Downloads.');
  } catch (e) {
    toast(`Export fehlgeschlagen: ${e.message}`);
  }
}

boot();
