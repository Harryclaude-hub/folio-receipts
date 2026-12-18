// Rechnung bearbeiten: Fotos, Angaben, Betraege mit Steuersaetzen, Wiederholung. Speichert selbst, waehrend man tippt.

import * as S from './speicher.js';
import {
  STANDARD_SAETZE, WIEDERHOLUNGEN, parseBetrag, formatZahl, formatEuro, parseSatz, formatSatz,
  heuteIso, datumAnzeigen, datumDerWiederholung, faelligeWiederholungen, rechnungSummen,
  saetzeSortiert, kinderVon, pfadNamen, neueId, istLeer, kopieVon,
} from './rechnen.js';
import { h, icon, toast, dialog, bestaetigen, eingabe, knopfIcon } from './ui.js';
import { fotoAufbereiten } from './foto.js';
import { state, thumbBild, vergissThumb } from './zustand.js';
import { satzTabelle } from './dashboard.js';

/** ctx: { seite(optionen), erzeugeWiederholungen(id) }. Gibt die Funktionen des Editors zurueck. */
export function erzeugeEditor(ctx) {
  const { seite, erzeugeWiederholungen } = ctx;
  let editor = null;

  function ordnerAuswahl() {
    const aus = [];
    const geh = (pid) => {
      for (const k of kinderVon(state.knoten, pid)) {
        aus.push({ id: k.id, label: pfadNamen(state.knoten, k.id).join(' / ') });
        geh(k.id);
      }
    };
    geh(null);
    return aus;
  }

  function planSpeichern() {
    if (!editor) return;
    editor.dirty = true;
    clearTimeout(editor.timer);
    editor.timer = setTimeout(speichernJetzt, 450);
  }

  async function speichernJetzt() {
    if (!editor || !editor.dirty || editor.geloescht) return;
    clearTimeout(editor.timer);
    editor.dirty = false;
    const r = editor.r;
    if (!state.rechnungen.has(r.id)) {
      if (istLeer(r)) return;
      state.rechnungen.set(r.id, r);
      state.entwuerfe.delete(r.id);
    }
    r.geaendert = Date.now();
    try {
      await S.setzen('rechnungen', r);
    } catch (e) {
      editor.dirty = true;
      toast(`Nicht gespeichert: ${e.message}`);
    }
  }

  async function verlasseEditor() {
    const ed = editor;
    if (!ed) return;
    await speichernJetzt();
    editor = null;
    if (ed.geloescht) return;
    const r = ed.r;
    if (!state.rechnungen.has(r.id)) { state.entwuerfe.delete(r.id); return; }
    if (istLeer(r)) {
      await S.loeschen('rechnungen', r.id);
      state.rechnungen.delete(r.id);
      return;
    }
    if (r.rec) {
      const n = await erzeugeWiederholungen(r.id);
      if (n) toast(n === 1 ? 'Eine Kopie wurde angelegt.' : `${n} Kopien wurden angelegt.`);
    }
  }

  function zeigeEditor(id) {
    const r = state.rechnungen.get(id) || state.entwuerfe.get(id);
    editor = { r, timer: 0, dirty: false, geloescht: false };
    const zurueck = r.ordnerId && state.knoten.has(r.ordnerId) ? `#/o/${r.ordnerId}` : '#/';

    const aenderung = () => { planSpeichern(); zeichneSumme(); zeichneWiederholungInfo(); };

    // --- Fotos ---
    const fotoBereich = h('div', { class: 'fotos' });
    const kamera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'versteckt' });
    const galerie = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'versteckt' });
    const fotosHinzu = async (dateien) => {
      for (const d of Array.from(dateien)) {
        try {
          toast('Foto wird gespeichert …');
          const f = await fotoAufbereiten(d);
          const fid = neueId();
          await S.setzen('fotos', { id: fid, rechnungId: r.id, blob: f.blob, vorschau: f.vorschau, b: f.b, h: f.h });
          r.fotoIds.push(fid);
          editor.dirty = true;
          await speichernJetzt();
          zeichneFotos();
        } catch (e) {
          toast(`Foto nicht gespeichert: ${e.message}`);
        }
      }
    };
    kamera.addEventListener('change', () => { fotosHinzu(kamera.files); kamera.value = ''; });
    galerie.addEventListener('change', () => { fotosHinzu(galerie.files); galerie.value = ''; });

    const zeichneFotos = () => {
      fotoBereich.replaceChildren(
        ...r.fotoIds.map((fid, i) => h('button', { type: 'button', class: 'foto', 'aria-label': `Foto ${i + 1} ansehen`, onclick: () => fotoAnsehen(fid) }, thumbBild(fid))),
        h('button', { type: 'button', class: 'foto-neu', onclick: () => kamera.click() }, icon('kamera'), 'Foto'),
        h('button', { type: 'button', class: 'foto-neu', onclick: () => galerie.click() }, icon('bild'), 'Galerie'));
    };

    const fotoAnsehen = async (fid) => {
      const f = await S.holen('fotos', fid);
      if (!f) return;
      const url = URL.createObjectURL(f.blob);
      const aktion = await dialog({
        titel: 'Beleg', klasse: 'foto-ansicht',
        inhalt: h('img', { src: url, alt: 'Belegfoto' }),
        knoepfe: [{ text: 'Foto löschen', art: 'gefahr', wert: 'weg' }, { text: 'Schließen', art: 'primaer', wert: null }],
      });
      URL.revokeObjectURL(url);
      if (aktion !== 'weg') return;
      if (!(await bestaetigen('Foto löschen?', 'Das Foto wird endgültig gelöscht.', 'Löschen', true))) return;
      r.fotoIds = r.fotoIds.filter((x) => x !== fid);
      await S.loeschen('fotos', fid);
      vergissThumb(fid);
      editor.dirty = true;
      await speichernJetzt();
      zeichneFotos();
    };

    // --- Angaben ---
    const laeden = [...new Set([...state.rechnungen.values()].map((x) => x.laden).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')).slice(0, 200);
    const laden = h('input', { type: 'text', id: 'f-laden', value: r.laden, maxlength: '200', list: 'laeden', autocomplete: 'off', oninput: (e) => { r.laden = e.target.value; aenderung(); } });
    const nummer = h('input', { type: 'text', id: 'f-nummer', value: r.nummer, maxlength: '100', autocomplete: 'off', oninput: (e) => { r.nummer = e.target.value; aenderung(); } });
    const datum = h('input', { type: 'date', id: 'f-datum', value: r.datum, onchange: (e) => { if (e.target.value) { r.datum = e.target.value; aenderung(); } } });
    const ordner = h('select', { id: 'f-ordner', onchange: (e) => { r.ordnerId = e.target.value || null; aenderung(); } },
      h('option', { value: '', text: 'Ohne Ordner' }),
      ordnerAuswahl().map((o) => h('option', { value: o.id, text: o.label, selected: o.id === r.ordnerId })));
    const notiz = h('textarea', { id: 'f-notiz', maxlength: '2000', rows: '2', oninput: (e) => { r.notiz = e.target.value; aenderung(); } });
    notiz.value = r.notiz;

    // --- Betraege ---
    const positionen = h('div');
    const summeBox = h('div');
    const modusKnopf = (wert, text) => h('button', {
      type: 'button', 'aria-pressed': String(r.modus === wert), text,
      onclick: () => { r.modus = wert; aenderung(); zeichneModus(); zeichnePositionen(); },
    });
    const modus = h('div', { class: 'segment', role: 'group', 'aria-label': 'Beträge sind' });
    const zeichneModus = () => modus.replaceChildren(modusKnopf('brutto', 'Brutto'), modusKnopf('netto', 'Netto'));

    const zeichnePositionen = () => {
      positionen.replaceChildren(...r.positionen.map((p) => positionsBlock(p)), h('p', {}, h('button', {
        type: 'button', class: 'textknopf',
        onclick: () => {
          const letzter = r.positionen[r.positionen.length - 1];
          r.positionen.push({ id: neueId(), text: '', satz: letzter ? letzter.satz : 20, betrag: 0, ust: null });
          aenderung(); zeichnePositionen();
        },
      }, '+ Weiteren Betrag mit anderem Steuersatz')));
    };

    const positionsBlock = (p) => {
      const text = h('input', { type: 'text', value: p.text, maxlength: '200', placeholder: 'Bezeichnung (optional)', 'aria-label': 'Bezeichnung', oninput: (e) => { p.text = e.target.value; aenderung(); } });
      const betrag = h('input', {
        type: 'text', class: 'zahl', inputmode: 'decimal', value: p.betrag ? formatZahl(p.betrag) : '', placeholder: '0,00',
        'aria-label': r.modus === 'netto' ? 'Betrag netto in Euro' : 'Betrag brutto in Euro', autocomplete: 'off',
        oninput: (e) => {
          const c = parseBetrag(e.target.value);
          p.betrag = c ?? 0;
          e.target.setAttribute('aria-invalid', String(e.target.value.trim() !== '' && c === null));
          aenderung();
        },
        onblur: (e) => { if (p.betrag) e.target.value = formatZahl(p.betrag); },
      });
      const saetze = [...new Set([...STANDARD_SAETZE, p.satz])];
      const satz = h('select', {
        'aria-label': 'Steuersatz',
        onchange: async (e) => {
          if (e.target.value === 'andere') {
            const eing = await eingabe('Anderer Steuersatz', 'Prozent, zum Beispiel 5,5', '', { modus: 'decimal' });
            const n = eing == null ? null : parseSatz(eing);
            if (n == null) { e.target.value = String(p.satz); if (eing) toast('Das ist kein gültiger Steuersatz.'); return; }
            p.satz = n;
            zeichnePositionen();
          } else p.satz = Number(e.target.value);
          state.meta.letzterSatz = p.satz;
          S.metaSetzen('letzterSatz', p.satz).catch(() => {});
          aenderung();
        },
      }, saetze.map((s) => h('option', { value: String(s), selected: s === p.satz, text: formatSatz(s) })), h('option', { value: 'andere', text: 'Anderer …' }));
      const weg = r.positionen.length > 1
        ? h('button', { type: 'button', class: 'icon-knopf', 'aria-label': 'Betrag entfernen', onclick: () => { r.positionen = r.positionen.filter((x) => x !== p); aenderung(); zeichnePositionen(); } }, icon('papierkorb'))
        : h('span');
      const ustFeld = p.ust != null
        ? h('div', { class: 'position-ust' },
          h('label', { class: 'feld-name', text: 'USt laut Beleg' }),
          h('input', {
            type: 'text', class: 'zahl', inputmode: 'decimal', value: formatZahl(p.ust), 'aria-label': 'Umsatzsteuer laut Beleg in Euro',
            oninput: (e) => { p.ust = parseBetrag(e.target.value); aenderung(); },
          }),
          h('button', { type: 'button', class: 'textknopf', text: 'Wieder rechnen lassen', onclick: () => { p.ust = null; aenderung(); zeichnePositionen(); } }))
        : h('div', { class: 'position-ust' }, h('button', { type: 'button', class: 'textknopf', text: 'USt-Betrag vom Beleg selbst eintragen', onclick: () => { p.ust = 0; aenderung(); zeichnePositionen(); } }));
      return h('div', { class: 'position' },
        text,
        h('div', { class: 'position-zeile' }, betrag, satz, weg),
        ustFeld);
    };

    const zeichneSumme = () => {
      const s = rechnungSummen(r);
      const saetze = saetzeSortiert(s);
      if (!saetze.length || !s.brutto && !s.netto) {
        summeBox.replaceChildren(h('p', { class: 'hinweis-text', text: 'Trag oben einen Betrag ein, dann rechnet das Folio Netto, Steuer und Brutto aus.' }));
        return;
      }
      summeBox.replaceChildren(
        h('div', { class: 'summe' },
          h('div', { class: 'summe-titel', text: 'Diese Rechnung' }),
          h('div', { class: 'zahl-gross', text: formatEuro(s.brutto) }),
          h('dl', { class: 'summe-zeilen' }, h('dt', { text: 'Netto' }), h('dd', { text: formatEuro(s.netto) }), h('dt', { text: 'Umsatzsteuer' }), h('dd', { text: formatEuro(s.ust) })),
          satzTabelle(saetze, s)));
    };

    // --- Wiederholung ---
    const wdhInfo = h('p', { class: 'hinweis-text' });
    const bis = h('input', { type: 'date', id: 'f-bis', value: r.rec?.bis || '', onchange: (e) => { if (r.rec) { r.rec.bis = e.target.value || null; aenderung(); } } });
    const bisFeld = h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Bis (leer = ohne Ende)' }), bis);
    const wdh = h('select', {
      id: 'f-wdh',
      onchange: (e) => {
        r.rec = e.target.value ? { every: e.target.value, bis: r.rec?.bis || null, next: r.rec?.next || 1 } : null;
        aenderung();
      },
    }, h('option', { value: '', text: 'Einmalig, keine Wiederholung' }),
    Object.entries(WIEDERHOLUNGEN).map(([k, v]) => h('option', { value: k, text: v, selected: r.rec?.every === k })));

    const zeichneWiederholungInfo = () => {
      bisFeld.classList.toggle('versteckt', !r.rec);
      if (!r.rec) { wdhInfo.textContent = 'Für Mieten, Abos und alles, was regelmäßig kommt: Das Folio legt die Kopien dann von selbst an, sobald das Datum erreicht ist.'; return; }
      const faellig = faelligeWiederholungen(r.rec, r.datum, heuteIso());
      const naechste = datumDerWiederholung(r.datum, r.rec.every, Math.max(1, r.rec.next || 1));
      wdhInfo.textContent = faellig.length
        ? `Beim Fertigstellen werden ${faellig.length === 1 ? 'eine Kopie' : `${faellig.length} Kopien`} bis heute angelegt (ab ${datumAnzeigen(faellig[0].datum)}). Danach kommt automatisch die nächste.`
        : `Die nächste Kopie wird am ${datumAnzeigen(naechste)} angelegt, sobald das Datum erreicht ist.`;
    };

    // --- Seite ---
    const duplizieren = async () => {
      await speichernJetzt();
      if (!state.rechnungen.has(r.id)) { toast('Trag zuerst etwas ein.'); return; }
      const anzahl = h('input', { type: 'text', inputmode: 'numeric', value: '1', 'aria-label': 'Wie viele Kopien', maxlength: '2' });
      const schritt = h('select', { 'aria-label': 'Datum der Kopien' },
        h('option', { value: '', text: 'Datum bleibt gleich' }),
        Object.entries(WIEDERHOLUNGEN).map(([k, v]) => h('option', { value: k, text: `${v} ein Datum weiter` })));
      const n = await dialog({
        titel: 'Rechnung duplizieren',
        inhalt: [
          h('p', { text: 'Legt Kopien mit denselben Beträgen im selben Ordner an, ohne Foto.' }),
          h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Wie viele Kopien (1 bis 60)' }), anzahl),
          h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Datum' }), schritt),
        ],
        knoepfe: [
          { text: 'Abbrechen', wert: 0 },
          { text: 'Duplizieren', art: 'primaer', wert: () => Math.min(60, Math.max(0, parseInt(anzahl.value, 10) || 0)) },
        ],
        abbruch: 0,
      });
      if (!n) return;
      const kopien = [];
      for (let i = 1; i <= n; i++) {
        kopien.push(kopieVon(r, schritt.value ? datumDerWiederholung(r.datum, schritt.value, i) : r.datum));
      }
      await S.setzen('rechnungen', kopien);
      kopien.forEach((k) => state.rechnungen.set(k.id, k));
      toast(n === 1 ? 'Eine Kopie angelegt.' : `${n} Kopien angelegt.`);
    };

    const loeschen = async () => {
      if (!(await bestaetigen('Rechnung löschen?', 'Die Rechnung und ihre Fotos werden endgültig gelöscht.', 'Löschen', true))) return;
      editor.geloescht = true;
      clearTimeout(editor.timer);
      await S.loeschen('fotos', r.fotoIds);
      await S.loeschen('rechnungen', r.id);
      state.rechnungen.delete(r.id);
      state.entwuerfe.delete(r.id);
      toast('Gelöscht.');
      location.hash = zurueck;
    };

    const fertig = async () => {
      await speichernJetzt();
      if (r.rec && state.rechnungen.has(r.id)) {
        const n = faelligeWiederholungen(r.rec, r.datum, heuteIso()).length;
        if (n > 1 && !(await bestaetigen('Mehrere Kopien anlegen?', `Das Datum liegt weit zurück. Es werden ${n} Kopien bis heute angelegt.`, 'Anlegen'))) return;
      }
      location.hash = zurueck;
    };

    seite({
      titel: r.laden || 'Rechnung',
      zurueck,
      aktiv: r.ordnerId,
      aktionen: [knopfIcon('kopie', 'Duplizieren', duplizieren), knopfIcon('papierkorb', 'Löschen', loeschen)],
      desktopAktion: h('button', { type: 'button', class: 'knopf primaer', onclick: fertig }, icon('haken'), 'Fertig'),
      inhalt: h('div', { class: 'editor-raster' },
        h('section', { class: 'editor-links' }, h('div', { class: 'abschnitt-kopf' }, h('span', { text: 'Beleg' })), fotoBereich, kamera, galerie),
        h('div', { class: 'editor-rechts' },
          h('section', { class: 'abschnitt' },
            h('div', { class: 'abschnitt-kopf' }, h('span', { text: 'Angaben' })),
            h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Laden' }), laden),
            h('datalist', { id: 'laeden' }, laeden.map((n) => h('option', { value: n }))),
            h('div', { class: 'zeile-felder' },
              h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Rechnungsnummer' }), nummer),
              h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Datum' }), datum)),
            h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Ordner' }), ordner),
            h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Notiz' }), notiz)),
          h('section', { class: 'abschnitt' },
            h('div', { class: 'abschnitt-kopf' }, h('span', { text: 'Beträge und Steuer' })),
            h('div', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Die Beträge auf dem Beleg sind' }), modus),
            positionen,
            h('p', { class: 'hinweis-text', text: 'Mehrere Steuersätze auf einer Rechnung: je Satz einen Betrag eintragen, wie auf dem Kassenbon.' }),
            summeBox),
          h('section', { class: 'abschnitt' },
            h('div', { class: 'abschnitt-kopf' }, h('span', { text: 'Wiederholung' })),
            h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Kommt diese Rechnung wieder?' }), wdh),
            bisFeld,
            wdhInfo),
          h('p', { class: 'hinweis-text', text: 'Alles wird automatisch auf diesem Gerät gespeichert.' }))),
      leiste: [h('button', { type: 'button', class: 'knopf primaer', onclick: fertig }, icon('haken'), 'Fertig')],
    });

    zeichneFotos();
    zeichneModus();
    zeichnePositionen();
    zeichneSumme();
    zeichneWiederholungInfo();
    if (!r.fotoIds.length && istLeer(r) && !state.rechnungen.has(r.id)) setTimeout(() => document.getElementById('f-laden')?.focus({ preventScroll: true }), 50);
  }
  return { zeigeEditor, verlasseEditor, speichernJetzt, offen: () => !!editor };
}
