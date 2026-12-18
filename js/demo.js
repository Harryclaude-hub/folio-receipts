// Fills an empty database with invented sample data so visitors see a working app right away.
import { neuerKnoten, neueRechnung, neueId } from './rechnen.js';
import * as S from './speicher.js';

const iso = (tageZurueck) => {
  const d = new Date(Date.now() - tageZurueck * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function demoDatenAnlegen() {
  if ((await S.alle('knoten')).length || (await S.alle('rechnungen')).length) return;
  const studio = neuerKnoten({ name: 'Studio', symbol: 'haus', farbe: 'blau' });
  const material = neuerKnoten({ name: 'Material', parentId: studio.id });
  const reisen = neuerKnoten({ name: 'Travel', farbe: 'blau' });
  const beispiele = [
    [studio, 'Northwind Office Supply', 'NW-1042', 4, [[20, 86.4]]],
    [studio, 'Lumen Electric', 'LE-220', 18, [[20, 129.9]]],
    [material, 'Harbor Hardware', 'HH-771', 9, [[20, 54.2], [10, 18.7]]],
    [material, 'Paperlane', 'PL-3310', 33, [[20, 41.0]]],
    [studio, 'Cloudmill Hosting', 'CM-5521', 41, [[20, 24.0]]],
    [reisen, 'Rail Express', 'RE-908', 52, [[10, 76.5]]],
    [reisen, 'Hotel Aurora', 'HA-114', 66, [[10, 212.0]]],
    [studio, 'Northwind Office Supply', 'NW-0987', 79, [[20, 133.6]]],
    [material, 'Harbor Hardware', 'HH-640', 104, [[20, 97.3]]],
    [studio, 'Lumen Electric', 'LE-198', 128, [[20, 129.9]]],
    [reisen, 'Rail Express', 'RE-731', 150, [[10, 58.0]]],
  ];
  const rechnungen = beispiele.map(([ordner, laden, nummer, tage, pos]) => {
    const r = neueRechnung(ordner.id);
    r.laden = laden; r.nummer = nummer; r.datum = iso(tage);
    r.positionen = pos.map(([satz, betrag]) => ({ id: neueId(), text: '', satz, betrag: Math.round(betrag * 100), ust: null }));
    return r;
  });
  await S.setzen('knoten', [studio, material, reisen]);
  await S.setzen('rechnungen', rechnungen);
}
