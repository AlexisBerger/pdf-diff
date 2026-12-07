'use strict';
// Usage : node test/run.js [dossier-de-test]
// Sans argument, les fixtures (PDF + dépôt git) sont créées dans un dossier temporaire.

const Module = require('module');
const path = require('path');
const assert = require('assert');
const mock = require('./mock-vscode');

const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'vscode') return mock.vscode;
  return origLoad.call(this, req, ...rest);
};

const { vscode, log, commands, answers } = mock;
const dir = process.argv[2] ? path.resolve(process.argv[2]) : require('./fixtures').prepareFixtures();
const ext = require('../src/extension');

const lastDiff = () => [...log].reverse().find((e) => e.cmd === 'vscode.diff');
const provider = () => vscode.workspace.providers['pdf-diff'];
const text = (uri) => provider().provideTextDocumentContent(uri);

(async () => {
  ext.activate({ subscriptions: [] });

  // 1. Deux fichiers sélectionnés dans l'explorateur
  const a = vscode.Uri.file(path.join(dir, 'v1.pdf'));
  const b = vscode.Uri.file(path.join(dir, 'v2.pdf'));
  await commands.get('pdfDiff.compareFiles')(a, [a, b]);
  let d = lastDiff();
  assert.strictEqual(d.args[2], 'v1.pdf ↔ v2.pdf');
  assert.match(await text(d.args[0]), /1 000 EUR/);
  assert.match(await text(d.args[1]), /1 200 EUR/);
  console.log('✓ compareFiles (multi-sélection)');

  // 2. Un seul fichier + boîte de dialogue
  answers.openDialog.push([b]);
  await commands.get('pdfDiff.compareFiles')(a, [a]);
  assert.strictEqual(lastDiff().args[2], 'v1.pdf ↔ v2.pdf');
  console.log('✓ compareFiles (dialogue)');

  // 3. Sélectionner puis comparer
  await commands.get('pdfDiff.selectForCompare')(b);
  await commands.get('pdfDiff.compareWithSelected')(a);
  assert.strictEqual(lastDiff().args[2], 'v2.pdf ↔ v1.pdf');
  console.log('✓ selectForCompare / compareWithSelected');

  // 4. HEAD ↔ copie de travail, appelé depuis le panneau Git (resourceState)
  const repoPdf = vscode.Uri.file(path.join(dir, 'repo', 'docs', 'contrat.pdf'));
  await commands.get('pdfDiff.compareWithHead')({ resourceUri: repoPdf });
  d = lastDiff();
  assert.strictEqual(d.args[2], 'contrat.pdf (HEAD) ↔ contrat.pdf (Working Tree)');
  assert.match(await text(d.args[0]), /1 200 EUR/);
  const working = await text(d.args[1]);
  assert.match(working, /Version 3/);
  assert.match(working, /\[no extractable text on this page\]/);
  console.log('✓ compareWithHead');

  // 5. Révision au choix (le plus ancien commit, avant renommage)
  answers.quickPick.push((items) => items[items.length - 1]);
  await commands.get('pdfDiff.compareWithRevision')(repoPdf);
  const qp = [...log].reverse().find((e) => e.quickPick);
  assert.strictEqual(qp.items.length, 3);
  d = lastDiff();
  assert.match(d.args[2], /^contrat\.pdf \([0-9a-f]{7}\) ↔/);
  assert.match(await text(d.args[0]), /1 000 EUR/);
  console.log('✓ compareWithRevision (suit le renommage old.pdf → docs/contrat.pdf)');

  // 6. Deux révisions
  answers.quickPick.push((items) => items[items.length - 1]); // base = plus ancien
  answers.quickPick.push((items) => items[1]); // = dernier commit (items[0] = arborescence de travail)
  await commands.get('pdfDiff.compareRevisions')(repoPdf);
  d = lastDiff();
  assert.match(await text(d.args[0]), /1 000 EUR/);
  assert.match(await text(d.args[1]), /1 200 EUR/);
  console.log('✓ compareRevisions');

  // 7. Patch unifié depuis le diff ouvert
  mock.setActiveTab({ input: new vscode.TabInputTextDiff(d.args[0], d.args[1]) });
  await commands.get('pdfDiff.showUnifiedPatch')();
  const patch = [...log].reverse().find((e) => e.openDoc).openDoc;
  assert.strictEqual(patch.language, 'diff');
  assert.match(patch.content, /^-Prix : 1 000 EUR HT$/m);
  assert.match(patch.content, /^\+Prix : 1 200 EUR HT$/m);
  assert.match(patch.content, /^@@ .* @@ Page 1 \/ 2$/m);
  console.log('✓ showUnifiedPatch');
  console.log('\n' + patch.content);

  // 8. Réglage view = unifiedPatch
  mock.settings.view = 'unifiedPatch';
  const before = log.filter((e) => e.cmd === 'vscode.diff').length;
  await commands.get('pdfDiff.compareFiles')(a, [a, b]);
  assert.strictEqual(log.filter((e) => e.cmd === 'vscode.diff').length, before);
  delete mock.settings.view;
  console.log('✓ pdfDiff.view = unifiedPatch');

  // 9. PDF protégé : mauvais puis bon mot de passe
  const s = vscode.Uri.file(path.join(dir, 'secret.pdf'));
  answers.inputBox.push('faux', 'secret');
  await commands.get('pdfDiff.compareFiles')(s, [s, a]);
  const prompts = log.filter((e) => e.inputBox).map((e) => e.inputBox);
  assert.deepStrictEqual(prompts, ['Enter the password for secret.pdf', 'Incorrect password. Enter the password for secret.pdf']);
  assert.match(await text(lastDiff().args[0]), /Document confidentiel/);
  console.log('✓ PDF protégé par mot de passe');

  // 10. Fichier hors dépôt Git
  await commands.get('pdfDiff.compareWithHead')(a);
  assert.match([...log].reverse().find((e) => e.error).error, /not inside a Git repository/);
  console.log('✓ erreur hors dépôt');

  // 11. Fichier supprimé (vu depuis le panneau Git)
  const gone = vscode.Uri.file(path.join(dir, 'repo', 'docs', 'supprime', 'contrat.pdf'));
  await commands.get('pdfDiff.compareWithHead')({ resourceUri: gone });
  d = lastDiff();
  assert.match(await text(d.args[0]), /does not exist at revision HEAD/);
  assert.match(await text(d.args[1]), /\[file does not exist\]/);
  console.log('✓ fichier inexistant');

  // 12. Masquer les en-têtes et pieds de page (bouton de la barre de titre)
  const h1 = vscode.Uri.file(path.join(dir, 'hf1.pdf'));
  const h2 = vscode.Uri.file(path.join(dir, 'hf2.pdf'));
  await commands.get('pdfDiff.compareFiles')(h1, [h1, h2]);
  d = lastDiff();
  assert.match(await text(d.args[1]), /ACME Corp/);
  await commands.get('pdfDiff.toggleHeadersFooters')();
  assert.strictEqual(mock.settings.hideHeadersFooters, true);
  assert.doesNotMatch(await text(d.args[1]), /ACME Corp/);
  assert.match(await text(d.args[1]), /Prix : 1 200 EUR HT/);
  await commands.get('pdfDiff.toggleHeadersFooters')();
  assert.match(await text(d.args[1]), /ACME Corp/);
  console.log('✓ masquer / afficher les en-têtes et pieds de page');

  // 13. Traduction française
  mock.setLanguage('fr', require('../l10n/bundle.l10n.fr.json'));
  await commands.get('pdfDiff.compareWithHead')(repoPdf);
  assert.strictEqual(lastDiff().args[2], 'contrat.pdf (HEAD) ↔ contrat.pdf (arborescence de travail)');
  assert.match(await text(lastDiff().args[1]), /\[aucun texte extractible sur cette page\]/);
  console.log('✓ interface en français');

  console.log('\nTous les tests passent.');
})().catch((e) => { console.error(e); process.exit(1); });
