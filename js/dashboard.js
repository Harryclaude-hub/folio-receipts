// Bausteine des Dashboards (Karten). Sie bekommen fertige Zahlen und bauen nur Oberflaeche, ohne Zustand und ohne Speicher.

import { h, icon } from './ui.js';
import { formatEuro, formatZahl, formatSatz, WIEDERHOLUNGEN } from './rechnen.js';
import { MONATE_KURZ, MONATE_LANG } from './auswertung.js';
import { saeulenDiagramm } from './diagramm.js';

function karte(klasse, titel, rechts, ...inhalt) {
  return h('section', { class: `karte ${klasse}` },
    h('header', { class: 'karte-kopf' }, h('h2', { class: 'karte-titel', text: titel }), rechts),
    ...inhalt);
}

export function satzTabelle(saetze, summe) {
  return h('table', { class: 'satztabelle' },
    h('caption', { text: 'Nach Steuersatz' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Satz' }), h('th', { scope: 'col', text: 'Netto' }), h('th', { scope: 'col', text: 'USt' }), h('th', { scope: 'col', text: 'Brutto' }))),
    h('tbody', {}, saetze.map(([satz, w]) => h('tr', {}, h('td', { text: formatSatz(satz) }), h('td', { text: formatZahl(w.netto) }), h('td', { text: formatZahl(w.ust) }), h('td', { text: formatZahl(w.brutto) })))),
    saetze.length > 1 ? h('tfoot', {}, h('tr', {}, h('td', { text: 'Summe' }), h('td', { text: formatZahl(summe.netto) }), h('td', { text: formatZahl(summe.ust) }), h('td', { text: formatZahl(summe.brutto) }))) : null);
}

/** Vier Kennzahlen. Die erste ist die Hauptzahl: alles, was ausgegeben wurde. */
export function kennzahlenReihe({ k, eingang }) {
  const d = k.veraenderungZumVormonat;
  const dText = d === null ? 'Vormonat: nichts' : d === 0 ? 'wie im Vormonat' : `${d > 0 ? '+' : '−'}${Math.abs(d)} % zum Vormonat`;
  const monat = MONATE_LANG[k.dieserMonat.monat - 1];
  return h('div', { class: 'kpis' },
    h('section', { class: 'kpi kpi-haupt', 'aria-label': 'Ausgaben gesamt' },
      h('div', { class: 'kpi-name', text: 'Ausgaben gesamt' }),
      h('div', { class: 'zahl-gross', text: formatEuro(k.gesamt.brutto) }),
      h('div', { class: 'kpi-unter' }, h('span', { text: `Netto ${formatEuro(k.gesamt.netto)}` }), h('span', { text: `Umsatzsteuer ${formatEuro(k.gesamt.ust)}` }))),
    h('section', { class: 'kpi', 'aria-label': `Ausgaben im ${monat}` },
      h('div', { class: 'kpi-name', text: monat }),
      h('div', { class: 'kpi-zahl', text: formatEuro(k.dieserMonat.brutto) }),
      h('div', { class: 'kpi-unter' }, d === null || d === 0 ? null : icon(d > 0 ? 'pfeilHoch' : 'pfeilRunter', 'klein'), h('span', { text: dText }))),
    h('section', { class: 'kpi', 'aria-label': 'Durchschnitt pro Monat' },
      h('div', { class: 'kpi-name', text: 'Ø pro Monat' }),
      h('div', { class: 'kpi-zahl', text: formatEuro(k.schnittProMonat) }),
      h('div', { class: 'kpi-unter', text: 'letzte 12 Monate' })),
    h('section', { class: 'kpi', 'aria-label': 'Anzahl Rechnungen' },
      h('div', { class: 'kpi-name', text: 'Rechnungen' }),
      h('div', { class: 'kpi-zahl', text: String(k.anzahl) }),
      eingang === null
        ? h('div', { class: 'kpi-unter', text: 'in diesem Bereich' })
        : eingang > 0
          ? h('a', { class: 'kpi-unter kpi-link', href: '#/eingang' }, icon('eingang', 'klein'), `${eingang} ohne Ordner`)
          : h('div', { class: 'kpi-unter', text: 'alle sortiert' })));
}

/** Ausgaben pro Monat als Saeulen. Zeichnet neu, wenn sich die Breite aendert. */
export function verlaufKarte(reihe) {
  const hatDaten = reihe.some((m) => m.count > 0);
  const legende = h('ul', { class: 'legende', 'aria-hidden': 'true' },
    h('li', {}, h('span', { class: 'punkt netto' }), 'Netto'),
    h('li', {}, h('span', { class: 'punkt ust' }), 'Umsatzsteuer'));
  if (!hatDaten) {
    return karte('k-verlauf', 'Ausgaben pro Monat', null,
      h('p', { class: 'leer-klein', text: 'In den letzten zwölf Monaten gibt es noch keine Rechnungen.' }));
  }
  const detail = h('p', { class: 'dg-detail', 'aria-live': 'polite' });
  const behaelter = h('div', { class: 'diagramm' });
  let gewaehlt = reihe.length - 1;
  let diagramm = null;
  const zeigeDetail = (i) => {
    const m = reihe[i];
    detail.replaceChildren(
      h('strong', { text: `${MONATE_LANG[m.monat - 1]} ${m.jahr}: ${formatEuro(m.brutto)}` }),
      h('span', { class: 'leise dg-detail-neben', text: `Netto ${formatEuro(m.netto)} · USt ${formatEuro(m.ust)} · ${m.count} ${m.count === 1 ? 'Rechnung' : 'Rechnungen'}` }));
  };
  const zeichne = () => {
    const w = behaelter.clientWidth;
    if (!w) return;
    diagramm = saeulenDiagramm(reihe, w, (i) => { gewaehlt = i; diagramm.waehle(i); zeigeDetail(i); });
    behaelter.replaceChildren(diagramm.svg);
    diagramm.waehle(gewaehlt);
  };
  let breite = 0;
  new ResizeObserver(() => {
    const w = behaelter.clientWidth;
    if (Math.abs(w - breite) > 1) { breite = w; zeichne(); }
  }).observe(behaelter);
  zeigeDetail(gewaehlt);
  return karte('k-verlauf', 'Ausgaben pro Monat', legende, behaelter, detail);
}

function tageBis(heute, datum) {
  const a = Date.UTC(+heute.slice(0, 4), +heute.slice(5, 7) - 1, +heute.slice(8, 10));
  const b = Date.UTC(+datum.slice(0, 4), +datum.slice(5, 7) - 1, +datum.slice(8, 10));
  return Math.round((b - a) / 864e5);
}

/** Was in den naechsten Wochen ansteht (wiederkehrende und in die Zukunft datierte Rechnungen). */
export function anstehendKarte({ liste, summe30, heute, max = 4 }) {
  const rechts = h('span', { class: 'karte-rechts', text: `30 Tage: ${formatEuro(summe30)}` });
  if (!liste.length) {
    return karte('k-anstehend', 'Anstehend', null,
      h('p', { class: 'leer-klein', text: 'Nichts geplant. Wiederkehrende Rechnungen und Rechnungen mit einem Datum in der Zukunft erscheinen hier.' }));
  }
  const sicht = liste.slice(0, max);
  return karte('k-anstehend', 'Anstehend', rechts,
    h('ul', { class: 'anst-liste' }, sicht.map((e) => {
      const tage = tageBis(heute, e.datum);
      const wann = tage === 1 ? 'morgen' : `in ${tage} Tagen`;
      return h('li', {}, h('a', { class: 'anst-zeile', href: `#/r/${e.rechnung.id}` },
        h('span', { class: 'anst-datum' }, h('strong', { text: String(Number(e.datum.slice(8, 10))) }), h('small', { text: MONATE_KURZ[Number(e.datum.slice(5, 7)) - 1] })),
        h('span', { class: 'anst-text' },
          h('span', { class: 'anst-name', text: e.laden || '(ohne Laden)' }),
          h('span', { class: 'anst-art', text: `${e.art === 'wiederkehrend' ? WIEDERHOLUNGEN[e.jede] : 'Geplant'} · ${wann}` })),
        h('span', { class: 'anst-betrag', text: formatEuro(e.brutto) })));
    })),
    liste.length > max ? h('p', { class: 'karte-fuss', text: `und ${liste.length - max} weitere in den nächsten 90 Tagen` }) : null);
}

export function steuerKarte(summe, saetze) {
  if (!saetze.length) {
    return karte('k-steuer', 'Umsatzsteuer', null, h('p', { class: 'leer-klein', text: 'Sobald Rechnungen da sind, steht hier die Steuer je Satz.' }));
  }
  return karte('k-steuer', 'Umsatzsteuer', h('span', { class: 'karte-rechts', text: formatEuro(summe.ust) }), satzTabelle(saetze, summe));
}

/** Wohin das Geld geht: die Laeden mit den hoechsten Ausgaben, als waagrechte Balken. */
export function laedenKarte(liste) {
  if (!liste.length) {
    return karte('k-laeden', 'Wohin das Geld geht', null, h('p', { class: 'leer-klein', text: 'Trag bei den Rechnungen den Laden ein, dann siehst du hier, wo am meisten ausgegeben wird.' }));
  }
  const spitze = Math.max(1, ...liste.map((l) => Math.max(0, l.brutto)));
  return karte('k-laeden', 'Wohin das Geld geht', null,
    h('ol', { class: 'laeden-liste' }, liste.map((l) => {
      const fuell = h('span', { class: 'balken-fuell' });
      fuell.style.width = `${Math.max(2, Math.round((Math.max(0, l.brutto) / spitze) * 100))}%`;
      return h('li', {},
        h('div', { class: 'laden-zeile' }, h('span', { class: 'laden-name', text: l.laden }), h('span', { class: 'laden-betrag', text: formatEuro(l.brutto) })),
        h('div', { class: 'balken', 'aria-hidden': 'true' }, fuell),
        h('div', { class: 'laden-neben', text: l.count === 1 ? '1 Rechnung' : `${l.count} Rechnungen` }));
    })));
}
