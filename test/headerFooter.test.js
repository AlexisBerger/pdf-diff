'use strict';
// Option « masquer les en-têtes et pieds de page ».

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { extractText, removeHeadersFooters } = require('../src/pdfText');
const { unifiedDiff } = require('../src/diff');

const fixture = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f));

(async () => {
  // Logique pure, sur une page A4 (842 pt de haut, marge de 10 % = 84 pt)
  const view = [0, 0, 595, 842];
  const page = (n, extra = []) => ({
    view,
    lines: [
      { text: 'Rapport annuel 2026', x: 60, y: 810 },          // en-tête répété
      { text: `Corps de la page ${n}`, x: 60, y: 700 },
      ...extra,
      { text: `- ${n} -`, x: 290, y: 30 },                      // numéro de page
    ],
  });
  const kept = removeHeadersFooters([
    page(1, [{ text: 'Note unique en bas', x: 60, y: 60 }]),
    page(2),
  ], 0.1);
  assert.deepStrictEqual(kept, [['Corps de la page 1', 'Note unique en bas'], ['Corps de la page 2']]);

  // Document d'une seule page : seuls les numéros de page sont retirés
  assert.deepStrictEqual(removeHeadersFooters([page(1)], 0.1), [['Rapport annuel 2026', 'Corps de la page 1']]);

  // Page tournée à 90° : les marges sont sur l'axe x
  assert.deepStrictEqual(removeHeadersFooters([{
    view, rotate: 90, lines: [{ text: '12', x: 20, y: 400 }, { text: 'Texte', x: 300, y: 400 }],
  }], 0.1), [['Texte']]);
  console.log('✓ en-têtes / pieds de page : détection');

  // Sur de vrais PDF : en-tête daté, pied « Page N / M » devenu « Page N sur M »
  // + mention ajoutée en pied de page ; seul le prix change dans le corps.
  const opts = { hideHeadersFooters: true };
  const a = await extractText(fixture('hf1.pdf'), opts);
  const b = await extractText(fixture('hf2.pdf'), opts);
  assert.doesNotMatch(b, /ACME Corp|Version 2|^Page \d/m);
  assert.match(a, /1\. Note de bas de page unique\./);
  const { added, removed, patch } = unifiedDiff(a, b);
  assert.strictEqual(added, 1);
  assert.strictEqual(removed, 1);
  assert.match(patch, /^\+Prix : 1 200 EUR HT$/m);

  // Sans l'option, tout est là, et les deux textes du pied ne sont plus collés
  const raw = await extractText(fixture('hf2.pdf'));
  assert.match(raw, /ACME Corp - Contrat confidentiel - 07\/12\/2026/);
  assert.match(raw, /Page 1 sur 3 Version 2 - brouillon/);
  console.log('✓ en-têtes / pieds de page : sur de vrais PDF');
})().catch((e) => { console.error(e); process.exit(1); });
