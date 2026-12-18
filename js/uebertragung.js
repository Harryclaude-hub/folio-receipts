// Sicherung und Uebertragung auf ein anderes Geraet, ohne Server dazwischen.
// Die Daten werden zu einer Datei gepackt (ZIP) und mit einem zufaelligen Code verschluesselt (krypto.js).
// Die Datei geht ueber einen Weg nach Wahl (AirDrop, Nachrichten, Mail, USB), den Code gibt man getrennt weiter.

import { h, icon, dialog, bestaetigen, toast, groesse, speichereDatei } from './ui.js';
import { backupBauen, backupLesen } from './export.js';
import { neuerCode, verschluesseln, entschluesseln, istVerschluesselt } from './krypto.js';
import * as S from './speicher.js';
import { state, vergissAlleThumbs } from './zustand.js';
import { heuteIso, bereinigeBaum } from './rechnen.js';

const bilderText = (n) => (n === 1 ? '1 Bild' : `${n} Bilder`);

const fotoAnzahl = () => {
  const ids = new Set();
  for (const r of state.rechnungen.values()) r.fotoIds.forEach((f) => ids.add(f));
  for (const k of state.knoten.values()) if (k.logoId) ids.add(k.logoId);
  return ids.size;
};

async function merkeSicherung() {
  state.meta.letzteSicherung = Date.now();
  try { await S.metaSetzen('letzteSicherung', state.meta.letzteSicherung); } catch { /* egal */ }
}

/** Zeigt einen Fortschrittsdialog und gibt { fortschritt, schliesse } zurueck. */
function arbeitsDialog(titel, text) {
  const balken = h('progress', { max: '1', value: '0', 'aria-label': titel });
  let beende = () => {};
  dialog({
    titel,
    inhalt: (b) => { beende = b; return h('div', {}, h('p', { text }), balken); },
    knoepfe: [],
  });
  return { fortschritt: (p) => { balken.value = p; }, schliesse: () => beende(true) };
}

async function ladeFotoBlob(id) {
  return (await S.holen('fotos', id))?.blob;
}

/** Der Code, gross und gut abschreibbar, mit Kopieren-Knopf. */
function codeAnzeige(code) {
  const kopieren = h('button', {
    type: 'button', class: 'knopf klein', onclick: async () => {
      try { await navigator.clipboard.writeText(code); toast('Code kopiert.'); } catch { toast('Kopieren ging nicht. Bitte den Code abschreiben.'); }
    },
  }, icon('kopie'), 'Code kopieren');
  return h('div', { class: 'code-kasten' },
    h('div', { class: 'feld-name', text: 'Dein Code' }),
    h('div', { class: 'code-gross', text: code, 'aria-label': code.split('').join(' ') }),
    kopieren);
}

/** Ergebnis: Datei (und Code) bereit. Teilen, speichern, abschreiben. */
async function ergebnisDialog({ blob, name, code, uebertragung }) {
  const datei = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  const kannTeilen = typeof navigator.canShare === 'function' && navigator.canShare({ files: [datei] });
  let getan = false;
  const speichern = () => { speichereDatei(blob, name); getan = true; toast(`Gespeichert (${groesse(blob.size)}).`); };
  const teilen = async () => {
    try { await navigator.share({ files: [datei], title: 'Folio' }); getan = true; } catch (e) {
      if (e && e.name !== 'AbortError') { toast('Teilen geht hier nicht. Die Datei wird stattdessen gespeichert.'); speichern(); }
    }
  };
  const inhalt = [
    code ? codeAnzeige(code) : null,
    code ? h('p', { class: 'hinweis-text warnung', text: 'Schreib den Code jetzt auf. Er wird nirgends gespeichert. Ohne ihn lässt sich die Datei nicht mehr öffnen.' }) : null,
    uebertragung ? h('ol', { class: 'schritte' },
      h('li', { text: 'Die Datei auf das andere Gerät bringen.' }),
      h('li', { text: 'Dort im Folio: Menü, „Von anderem Gerät empfangen“.' }),
      h('li', { text: 'Datei wählen und den Code eingeben.' })) : null,
    h('p', { class: 'hinweis-text', text: code
      ? `Datei: ${name} (${groesse(blob.size)}). Schick Datei und Code nicht in derselben Nachricht. Lösche die Datei danach wieder.`
      : `Datei: ${name} (${groesse(blob.size)}). Achtung: Diese Sicherung ist nicht verschlüsselt. Wer die Datei hat, kann alles lesen.` }),
    h('div', { class: 'knopf-reihe' },
      kannTeilen ? h('button', { type: 'button', class: 'knopf primaer', onclick: teilen }, icon('teilen'), 'Datei teilen') : null,
      h('button', { type: 'button', class: kannTeilen ? 'knopf' : 'knopf primaer', onclick: speichern }, icon('herunter'), 'Datei speichern')),
  ];
  await dialog({
    titel: uebertragung ? 'Datei und Code' : 'Sicherung fertig',
    inhalt,
    knoepfe: [{ text: 'Fertig', art: '', wert: true }],
  });
  if (getan) await merkeSicherung();
}

async function packen(verschluesselt) {
  const arbeit = arbeitsDialog(verschluesselt ? 'Wird verschlüsselt' : 'Wird gepackt', 'Das dauert bei vielen Fotos einen Moment.');
  try {
    const zip = await backupBauen({ knoten: state.knoten, rechnungen: state.rechnungen, holeFotoBlob: ladeFotoBlob });
    if (!verschluesselt) return { blob: zip, code: null };
    const code = neuerCode();
    const blob = await verschluesseln(zip, code, arbeit.fortschritt);
    return { blob, code };
  } finally {
    arbeit.schliesse();
  }
}

/** Menue "Auf anderes Geraet uebertragen": immer verschluesselt. */
export async function uebertragen() {
  if (!state.rechnungen.size && !state.knoten.size) { toast('Es gibt noch nichts zu übertragen.'); return; }
  const ok = await dialog({
    titel: 'Auf anderes Gerät übertragen',
    inhalt: [
      h('p', { text: `Alle Projekte, Ordner und Rechnungen (${state.rechnungen.size} Rechnungen, ${bilderText(fotoAnzahl())}) werden zu einer Datei gepackt und mit einem Code verschlüsselt. Ohne den Code ist die Datei wertlos, auch wenn sie unterwegs jemand in die Hände bekommt.` }),
      h('p', { class: 'hinweis-text', text: 'Es gibt keinen Server dazwischen. Du schickst die Datei selbst (AirDrop, Nachricht, E-Mail, USB). Den Code gibst du auf einem anderen Weg weiter.' }),
    ],
    knoepfe: [{ text: 'Abbrechen', wert: false }, { text: 'Datei erstellen', art: 'primaer', wert: true }],
    abbruch: false,
  });
  if (!ok) return;
  try {
    const { blob, code } = await packen(true);
    await ergebnisDialog({ blob, name: `folio-uebertragung_${heuteIso()}.folio`, code, uebertragung: true });
  } catch (e) {
    toast(`Das ging nicht: ${e.message}`);
  }
}

/** Menue "Sicherung erstellen": verschluesselt (empfohlen) oder als lesbares ZIP. */
export async function sicherungErstellen() {
  if (!state.rechnungen.size && !state.knoten.size) { toast('Es gibt noch nichts zu sichern.'); return; }
  const wahl = await dialog({
    titel: 'Sicherung erstellen',
    inhalt: [
      h('p', { text: `${state.rechnungen.size} Rechnungen und ${bilderText(fotoAnzahl())} werden in einer Datei gesichert. Lege sie an einem zweiten Ort ab (USB-Stick, Cloud, anderer Rechner).` }),
      h('p', { class: 'hinweis-text', text: 'Verschlüsselt (empfohlen): Die Datei ist ohne Code unlesbar, also auch in einer Cloud sicher. Unverschlüsselt: ein ZIP, das man ohne Code öffnen kann.' }),
    ],
    knoepfe: [
      { text: 'Abbrechen', wert: null },
      { text: 'Unverschlüsselt', wert: 'klar' },
      { text: 'Verschlüsselt', art: 'primaer', wert: 'zu' },
    ],
  });
  if (!wahl) return;
  try {
    const { blob, code } = await packen(wahl === 'zu');
    await ergebnisDialog({ blob, name: `folio-sicherung_${heuteIso()}.${wahl === 'zu' ? 'folio' : 'zip'}`, code, uebertragung: false });
  } catch (e) {
    toast(`Sicherung fehlgeschlagen: ${e.message}`);
  }
}

/** Fragt den Code ab. Gibt den Text zurueck oder null bei Abbruch. */
function codeAbfragen(fehler) {
  const feld = h('input', {
    type: 'text', class: 'code-feld', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    maxlength: '24', placeholder: 'XXXX-XXXX-XXXX-XXXX', 'aria-label': 'Code der Datei',
  });
  const p = dialog({
    titel: 'Code eingeben',
    inhalt: [
      h('p', { text: 'Die Datei ist verschlüsselt. Gib den Code ein, den du beim Erstellen bekommen hast.' }),
      h('label', { class: 'feld' }, h('span', { class: 'feld-name', text: 'Code' }), feld),
      h('p', { class: 'fehler', role: 'alert', text: fehler || '' }),
    ],
    knoepfe: [{ text: 'Abbrechen', wert: null }, { text: 'Öffnen', art: 'primaer', wert: () => feld.value }],
  });
  setTimeout(() => feld.focus(), 30);
  feld.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); feld.closest('dialog')?.querySelector('.primaer')?.click(); }
  });
  return p;
}

/** Menue "Von anderem Geraet empfangen" / "Sicherung einspielen". nachImport() zeichnet die Ansicht neu. */
export function empfangen(nachImport) {
  const wahl = h('input', { type: 'file', accept: '.folio,.zip,application/zip,application/octet-stream', class: 'versteckt' });
  wahl.addEventListener('change', async () => {
    const datei = wahl.files[0];
    wahl.remove();
    if (!datei) return;
    try {
      let blob = datei;
      if (await istVerschluesselt(datei)) {
        let fehler = '';
        for (;;) {
          const code = await codeAbfragen(fehler);
          if (code == null) return;
          const arbeit = arbeitsDialog('Wird entschlüsselt', 'Einen Moment, das Entschlüsseln ist absichtlich nicht ganz schnell.');
          try {
            blob = await entschluesseln(datei, code, arbeit.fortschritt);
            break;
          } catch (e) {
            fehler = e.message;
          } finally {
            arbeit.schliesse();
          }
        }
      }
      toast('Datei wird gelesen …');
      const inhalt = await backupLesen(blob);
      const ok = await bestaetigen('Daten übernehmen?',
        `${inhalt.knoten.length} Projekte und Ordner, ${inhalt.rechnungen.length} Rechnungen, ${bilderText(inhalt.fotos.length)}. Was es hier schon gibt, wird mit den Daten aus der Datei überschrieben, alles andere bleibt.`, 'Übernehmen');
      if (!ok) return;
      await uebernehmen(inhalt);
      toast('Fertig, die Daten sind da.');
      nachImport();
    } catch (e) {
      toast(`Das ging nicht: ${e.message}`);
    }
  });
  document.body.append(wahl);
  wahl.click();
}

/** Geprueftes Material aus backupLesen() in den Speicher und in den Arbeitsspeicher uebernehmen. */
async function uebernehmen(inhalt) {
  const { vorschauVon } = await import('./foto.js');
  const besitzer = new Map();
  inhalt.rechnungen.forEach((r) => r.fotoIds.forEach((f) => besitzer.set(f, r.id)));
  const fotoRecords = [];
  for (const f of inhalt.fotos) {
    const blob = new Blob([f.bytes], { type: 'image/jpeg' });
    let vorschau = blob;
    try { vorschau = await vorschauVon(blob); } catch { /* Original als Vorschau */ }
    fotoRecords.push({ id: f.id, rechnungId: besitzer.get(f.id) || '', blob, vorschau });
  }
  const neuerBaum = new Map(state.knoten);
  inhalt.knoten.forEach((k) => neuerBaum.set(k.id, k));
  const repariert = bereinigeBaum(neuerBaum); // verwaiste Ordner oder Kreise aus fremden Dateien
  await S.setzen('knoten', inhalt.knoten.concat(repariert.filter((k) => !inhalt.knoten.includes(k))));
  await S.setzen('fotos', fotoRecords);
  await S.setzen('rechnungen', inhalt.rechnungen);
  state.knoten = neuerBaum;
  inhalt.rechnungen.forEach((r) => state.rechnungen.set(r.id, r));
  vergissAlleThumbs();
}
