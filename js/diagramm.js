// Saeulendiagramm "Ausgaben pro Monat": je Monat Netto (unten) und Umsatzsteuer (oben) uebereinander.
// Reines SVG, ohne Bibliothek. Die Breite kommt vom Behaelter, damit die Schrift auf dem Handy nicht schrumpft.

import { s } from './ui.js';
import { MONATE_KURZ, glatteObergrenze, kurzEuro } from './auswertung.js';
import { formatEuro } from './rechnen.js';

/**
 * Zeichnet das Diagramm. Rueckgabe: { svg, waehle(index) }.
 * onWahl(index) wird bei Hover, Fokus und Antippen eines Monats gerufen.
 */
export function saeulenDiagramm(reihe, breite, onWahl) {
  const W = Math.max(260, Math.round(breite));
  const H = Math.round(Math.min(300, Math.max(180, W * 0.46)));
  const links = 46; const rechts = 6; const oben = 10; const unten = 24;
  const iw = W - links - rechts; const ih = H - oben - unten;
  const schritt = iw / reihe.length;
  const balken = Math.min(34, schritt * 0.62);
  const maxWert = glatteObergrenze(Math.max(0, ...reihe.map((m) => Math.max(0, m.brutto))));
  const y = (wert) => oben + ih - (Math.max(0, wert) / maxWert) * ih;
  const jedes = schritt < 30 ? 2 : 1;

  const gitter = [0, 0.5, 1].map((f) => {
    const gy = oben + ih - f * ih;
    return [
      s('line', { class: 'dg-gitter', x1: links, x2: W - rechts, y1: gy, y2: gy }),
      s('text', { class: 'dg-text', x: links - 6, y: gy + 4, 'text-anchor': 'end', text: kurzEuro(maxWert * f) }),
    ];
  });

  const gruppen = reihe.map((m, i) => {
    const cx = links + schritt * i + schritt / 2;
    const nettoPos = Math.max(0, m.netto);
    const ustPos = Math.max(0, Math.min(m.ust, m.brutto - nettoPos));
    const yNetto = y(nettoPos);
    const yUst = y(nettoPos + ustPos);
    const zeigeLabel = (reihe.length - 1 - i) % jedes === 0;
    const titel = `${MONATE_KURZ[m.monat - 1]} ${m.jahr}: ${formatEuro(m.brutto)}`;
    const g = s('g', {
      class: 'dg-monat', tabindex: '0', role: 'button', 'aria-label': titel,
      onpointerenter: () => onWahl(i), onfocus: () => onWahl(i), onclick: () => onWahl(i),
    },
    s('rect', { class: 'dg-treffer', x: links + schritt * i, y: oben, width: schritt, height: ih + unten }),
    nettoPos > 0 ? s('rect', { class: 'dg-netto', x: cx - balken / 2, y: yNetto, width: balken, height: oben + ih - yNetto, rx: 2 }) : null,
    ustPos > 0 ? s('rect', { class: 'dg-ust', x: cx - balken / 2, y: yUst, width: balken, height: Math.max(0, yNetto - yUst), rx: 2 }) : null,
    s('text', { class: 'dg-text dg-achse', x: cx, y: H - 7, 'text-anchor': 'middle', text: zeigeLabel ? (m.monat === 1 ? `${MONATE_KURZ[0]} ${String(m.jahr).slice(2)}` : MONATE_KURZ[m.monat - 1]) : '' }));
    return g;
  });

  const svg = s('svg', { class: 'diagramm-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': 'Ausgaben pro Monat, die letzten zwölf Monate' }, gitter, gruppen);
  const waehle = (index) => {
    svg.querySelectorAll('.dg-monat').forEach((g, i) => g.classList.toggle('gewaehlt', i === index));
  };
  return { svg, waehle };
}
