// Symbole und Farben fuer Ordner. Reine Daten, keine Oberflaeche (damit sie testbar sind).
// Strichsymbole auf 24 x 24, Strichstaerke 1,75, runde Enden (wie die Bedien-Symbole in ui.js).

export const ORDNER_SYMBOLE = {
  ordner: { name: 'Ordner', pfad: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  haus: { name: 'Haus', pfad: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6' },
  gebaeude: { name: 'Gebäude', pfad: 'M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18' },
  auto: { name: 'Auto', pfad: 'M5 17h14v-5l-2-5H7l-2 5zM5 12h14M8 17v2M16 17v2' },
  tasche: { name: 'Einkauf', pfad: 'M6 8h12l1 12H5zM9 8a3 3 0 0 1 6 0' },
  buero: { name: 'Büro', pfad: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16' },
  reise: { name: 'Reise', pfad: 'M3 13l18-9-6 17-3-7z' },
  essen: { name: 'Essen', pfad: 'M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 9h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2' },
  herz: { name: 'Gesundheit', pfad: 'M12 20s-7-4.500-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.500-7 10-7 10z' },
  kreuz: { name: 'Arzt', pfad: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z' },
  handy: { name: 'Handy', pfad: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2' },
  laptop: { name: 'Computer', pfad: 'M5 6h14v9H5zM3 19h18' },
  strom: { name: 'Strom', pfad: 'M13 3L5 14h6l-1 7 8-11h-6z' },
  flamme: { name: 'Heizung', pfad: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z' },
  tropfen: { name: 'Wasser', pfad: 'M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z' },
  schild: { name: 'Versicherung', pfad: 'M12 3l7 3v6c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6z' },
  muenze: { name: 'Geld', pfad: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v8M9.500 10.500h4a1.500 1.500 0 0 1 0 3h-3a1.500 1.500 0 0 0 0 3h4' },
  buch: { name: 'Bildung', pfad: 'M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9' },
  geschenk: { name: 'Geschenk', pfad: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-3-5-3-5-1s3 1 5 1zM12 7c2-3 5-3 5-1s-3 1-5 1z' },
  blatt: { name: 'Garten', pfad: 'M5 19c0-8 5-14 14-14 0 9-6 14-14 14zM5 19l8-8' },
  werkzeug: { name: 'Werkzeug', pfad: 'M15 4a4.500 4.500 0 0 0-4 6.500L4 17.500 6.500 20l7-7A4.500 4.500 0 0 0 20 9l-3 3-2.500-.500L14 8z' },
  stern: { name: 'Favorit', pfad: 'M12 4l2.500 5 5.500.800-4 3.900 1 5.500-5-2.700-5 2.700 1-5.500-4-3.900 5.500-.800z' },
};

export const ORDNER_FARBEN = {
  gruen: 'Grün',
  blau: 'Blau',
  terrakotta: 'Terrakotta',
  ocker: 'Ocker',
  violett: 'Violett',
  rosa: 'Rosa',
  tuerkis: 'Türkis',
  grau: 'Grau',
};

export const STANDARD_SYMBOL = 'ordner';
export const STANDARD_FARBE = 'gruen';

export const istSymbol = (s) => typeof s === 'string' && Object.hasOwn(ORDNER_SYMBOLE, s);
export const istFarbe = (f) => typeof f === 'string' && Object.hasOwn(ORDNER_FARBEN, f);
