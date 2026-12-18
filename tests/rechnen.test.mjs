import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBetrag, formatZahl, formatEuro, parseSatz, rundeCent,
  addMonate, addTage, datumDerWiederholung, faelligeWiederholungen, istDatum,
  rechnungSummen, baumSummen, nachkommenIds, pfadNamen,
  pruefeRechnung, pruefeKnoten, neueRechnung, istLeer, kopieVon,
} from '../js/rechnen.js';

test('Betrag lesen', () => {
  const faelle = [
    ['12,50', 1250], ['12.50', 1250], ['1.234,56', 123456], ['1,234.56', 123456],
    ['1.234', 123400], ['12.345.678', 1234567800], ['12,5', 1250], ['0,99', 99], ['7', 700],
    ['-3,20', -320], ['  4,00 € ', 400], ['5 EUR', 500], ['0,005', 1], ['0,004', 0],
    ['', null], ['abc', null], ['1,2,3x', null], ['-', null], ['.', null],
  ];
  for (const [ein, soll] of faelle) assert.equal(parseBetrag(ein), soll, `parseBetrag(${JSON.stringify(ein)})`);
});

test('Betrag anzeigen', () => {
  assert.equal(formatZahl(123456), '1.234,56');
  assert.equal(formatZahl(5), '0,05');
  assert.equal(formatZahl(-100000), '-1.000,00');
  assert.equal(formatEuro(0), '0,00 €');
  assert.equal(formatZahl(100000000), '1.000.000,00');
});

test('Steuersatz lesen', () => {
  assert.equal(parseSatz('20 %'), 20);
  assert.equal(parseSatz('5,5'), 5.5);
  assert.equal(parseSatz('101'), null);
  assert.equal(parseSatz('x'), null);
});

test('Runden wie die Kasse', () => {
  assert.equal(rundeCent(0.5), 1);
  assert.equal(rundeCent(-0.5), -1);
  assert.equal(rundeCent(2.49999), 2);
});

const rechnung = (modus, positionen) => ({ id: 'a', modus, positionen });

test('Brutto: 20 Prozent aus 120 Euro sind 20 Euro Steuer', () => {
  const s = rechnungSummen(rechnung('brutto', [{ satz: 20, betrag: 12000 }]));
  assert.deepEqual([s.brutto, s.netto, s.ust], [12000, 10000, 2000]);
});

test('Netto: 20 Prozent auf 100 Euro', () => {
  const s = rechnungSummen(rechnung('netto', [{ satz: 20, betrag: 10000 }]));
  assert.deepEqual([s.brutto, s.netto, s.ust], [12000, 10000, 2000]);
});

test('Mehrere Saetze: je Satz getrennt, Summen stimmen', () => {
  const s = rechnungSummen(rechnung('brutto', [
    { satz: 20, betrag: 1000 }, { satz: 20, betrag: 500 },
    { satz: 10, betrag: 1100 }, { satz: 0, betrag: 300 },
  ]));
  assert.deepEqual(s.byRate['20'], { brutto: 1500, netto: 1250, ust: 250 });
  assert.deepEqual(s.byRate['10'], { brutto: 1100, netto: 1000, ust: 100 });
  assert.deepEqual(s.byRate['0'], { brutto: 300, netto: 300, ust: 0 });
  assert.equal(s.brutto, 2900);
  assert.equal(s.netto, 2550);
  assert.equal(s.ust, 350);
  assert.equal(s.brutto - s.netto, s.ust);
});

test('Gerundet wird je Satz einmal, nicht je Position', () => {
  // 3 mal 1,00 Euro brutto bei 19 %: je Position 0,16 (3 x 0,16 = 0,48), je Satz 3,00 -> 0,48
  // 3 mal 0,55 Euro: je Position 0,09 (0,27), je Satz 1,65 * 19/119 = 0,2634 -> 0,26
  const s = rechnungSummen(rechnung('brutto', [{ satz: 19, betrag: 55 }, { satz: 19, betrag: 55 }, { satz: 19, betrag: 55 }]));
  assert.equal(s.ust, 26);
});

test('Fester USt-Betrag laut Beleg ersetzt die Rechnung', () => {
  const s = rechnungSummen(rechnung('brutto', [{ satz: 20, betrag: 1200, ust: 199 }]));
  assert.deepEqual([s.brutto, s.netto, s.ust], [1200, 1001, 199]);
});

test('Gutschrift (negativ) rechnet mit', () => {
  const s = rechnungSummen(rechnung('brutto', [{ satz: 20, betrag: -1200 }]));
  assert.deepEqual([s.brutto, s.netto, s.ust], [-1200, -1000, -200]);
});

test('Ordnerbaum: alles rechnet stufenweise bis ganz nach oben', () => {
  const knoten = new Map([
    ['p', { id: 'p', name: 'Umbau', parentId: null }],
    ['k', { id: 'k', name: 'Kueche', parentId: 'p' }],
    ['b', { id: 'b', name: 'Bad', parentId: 'p' }],
    ['q', { id: 'q', name: 'Auto', parentId: null }],
  ]);
  const r = (id, ordner, betrag) => ({ id, ordnerId: ordner, modus: 'brutto', positionen: [{ satz: 20, betrag }] });
  const liste = [r('1', 'k', 1200), r('2', 'k', 2400), r('3', 'b', 600), r('4', 'p', 1200), r('5', 'q', 6000), r('6', null, 120), r('7', 'weg', 120)];
  const { gesamt, nach } = baumSummen(knoten, liste);
  assert.equal(nach.get('k').brutto, 3600);
  assert.equal(nach.get('k').count, 2);
  assert.equal(nach.get('b').brutto, 600);
  assert.equal(nach.get('p').brutto, 3600 + 600 + 1200);
  assert.equal(nach.get('p').count, 4);
  assert.equal(nach.get('q').brutto, 6000);
  assert.equal(gesamt.brutto, 1200 + 2400 + 600 + 1200 + 6000 + 120 + 120);
  assert.equal(gesamt.count, 7);
  assert.equal(nach.get('p').byRate['20'].brutto, nach.get('p').brutto);
  assert.deepEqual([...nachkommenIds(knoten, 'p')].sort(), ['b', 'k', 'p']);
  assert.deepEqual(pfadNamen(knoten, 'k'), ['Umbau', 'Kueche']);
});

test('Datum: Monatsende und Schaltjahr', () => {
  assert.equal(addMonate('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonate('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonate('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonate('2026-03-31', -1), '2026-02-28');
  assert.equal(addTage('2026-12-30', 3), '2027-01-02');
  assert.equal(istDatum('2026-02-30'), false);
  assert.equal(istDatum('2028-02-29'), true);
});

test('Wiederholung rechnet vom Start aus, ohne Abdriften', () => {
  assert.equal(datumDerWiederholung('2026-01-31', 'monatlich', 1), '2026-02-28');
  assert.equal(datumDerWiederholung('2026-01-31', 'monatlich', 2), '2026-03-31');
  assert.equal(datumDerWiederholung('2026-01-10', 'quartal', 3), '2026-10-10');
  assert.equal(datumDerWiederholung('2026-01-10', 'jaehrlich', 2), '2028-01-10');
  assert.equal(datumDerWiederholung('2026-01-10', 'woechentlich', 2), '2026-01-24');
});

test('Faellige Wiederholungen: nur bis heute, nur bis Enddatum, ab next', () => {
  const rec = { every: 'monatlich', bis: null, next: 1 };
  const a = faelligeWiederholungen(rec, '2026-07-15', '2026-10-21');
  assert.deepEqual(a.map((x) => x.datum), ['2026-08-15', '2026-09-15', '2026-10-15']);
  const b = faelligeWiederholungen({ ...rec, next: 3 }, '2026-07-15', '2026-10-21');
  assert.deepEqual(b.map((x) => x.k), [3]);
  const c = faelligeWiederholungen({ ...rec, bis: '2026-09-01' }, '2026-07-15', '2026-10-21');
  assert.deepEqual(c.map((x) => x.datum), ['2026-08-15']);
  assert.deepEqual(faelligeWiederholungen(rec, '2026-11-01', '2026-10-21'), []);
  assert.deepEqual(faelligeWiederholungen({ every: 'kaputt', next: 1 }, '2026-01-01', '2026-10-21'), []);
  const viele = faelligeWiederholungen({ every: 'woechentlich', next: 1 }, '1990-01-01', '2026-10-21', 500);
  assert.equal(viele.length, 500);
});

test('Import-Pruefung bereinigt Muell', () => {
  assert.equal(pruefeRechnung(null), null);
  assert.equal(pruefeRechnung({ id: '../boese' }), null);
  assert.equal(pruefeKnoten({ id: 'x', name: '   ' }), null);
  const r = pruefeRechnung({
    id: 'r1', laden: 'A'.repeat(500), datum: 'kein Datum', modus: 'komisch',
    positionen: [{ satz: 'abc', betrag: 1.5 }, { satz: 20, betrag: 1000, ust: 'x' }, 'muell'],
    fotoIds: ['ok-1', '../../x', 5], rec: { every: 'taeglich' },
  });
  assert.equal(r.laden.length, 200);
  assert.equal(r.modus, 'brutto');
  assert.equal(istDatum(r.datum), true);
  assert.equal(r.positionen.length, 2);
  assert.equal(r.positionen[0].betrag, 0);
  assert.equal(r.positionen[1].ust, null);
  assert.deepEqual(r.fotoIds, ['ok-1']);
  assert.equal(r.rec, null);
});

test('Leere Rechnung, Kopie', () => {
  const r = neueRechnung('o1');
  assert.equal(istLeer(r), true);
  r.positionen[0].betrag = 100;
  assert.equal(istLeer(r), false);
  r.fotoIds = ['f'];
  r.rec = { every: 'monatlich', bis: null, next: 1 };
  const k = kopieVon(r, '2026-12-01');
  assert.notEqual(k.id, r.id);
  assert.notEqual(k.positionen[0].id, r.positionen[0].id);
  assert.deepEqual(k.fotoIds, []);
  assert.equal(k.rec, null);
  assert.equal(k.datum, '2026-12-01');
});
