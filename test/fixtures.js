'use strict';
// Prépare un dossier temporaire de test : les PDF de test/fixtures + un dépôt git
// avec un historique (création, renommage, modification, changement non commité).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

function prepareFixtures() {
  const src = path.join(__dirname, 'fixtures');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-diff-test-'));
  for (const f of ['v1.pdf', 'v2.pdf', 'v3.pdf', 'secret.pdf', 'hf1.pdf', 'hf2.pdf']) {
    fs.copyFileSync(path.join(src, f), path.join(dir, f));
  }

  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Test', '-c', 'user.email=test@example.com',
    '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args,
  ], { cwd: repo, stdio: 'pipe' });

  git('init', '-q');
  fs.copyFileSync(path.join(src, 'v1.pdf'), path.join(repo, 'old.pdf'));
  git('add', '.');
  git('commit', '-qm', 'Version initiale');
  fs.mkdirSync(path.join(repo, 'docs'));
  git('mv', 'old.pdf', 'docs/contrat.pdf');
  git('commit', '-qm', 'Déplacement');
  fs.copyFileSync(path.join(src, 'v2.pdf'), path.join(repo, 'docs', 'contrat.pdf'));
  git('commit', '-qam', 'Nouveaux tarifs');
  fs.copyFileSync(path.join(src, 'v3.pdf'), path.join(repo, 'docs', 'contrat.pdf'));
  return dir;
}

module.exports = { prepareFixtures };
