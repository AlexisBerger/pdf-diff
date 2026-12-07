'use strict';
// Tests aléatoires de l'algorithme de diff : reconstruction, application du
// patch unifié et minimalité (comparée à `git diff --minimal`).

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { diffLines, unifiedDiff, splitLines } = require('../src/diff');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-diff-fuzz-'));

function rnd(n) {
  return Array.from({ length: n }, () => 'l' + Math.floor(Math.random() * 6));
}

/** Applique un patch unifié en mémoire (vérifie aussi les lignes de contexte). */
function applyPatch(oldText, patch) {
  const src = splitLines(oldText);
  const out = [];
  let i = 0;
  const lines = splitLines(patch);
  for (let k = 0; k < lines.length; k++) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/.exec(lines[k]);
    if (!m) continue;
    const start = Number(m[1]) - (m[2] === '0' ? 0 : 1);
    while (i < start) out.push(src[i++]);
    for (k++; k < lines.length && !lines[k].startsWith('@@'); k++) {
      const [op, text] = [lines[k][0], lines[k].slice(1)];
      if (op === ' ' || op === '-') { assert.strictEqual(src[i], text, 'contexte incohérent'); i++; }
      if (op === ' ' || op === '+') out.push(text);
    }
    k--;
  }
  while (i < src.length) out.push(src[i++]);
  return out.map((l) => l + '\n').join('');
}

for (let t = 0; t < 300; t++) {
  const a = rnd(Math.floor(Math.random() * 30));
  const b = rnd(Math.floor(Math.random() * 30));
  const ops = diffLines(a, b);
  assert.deepStrictEqual(ops.filter((o) => o.type !== '+').map((o) => o.line), a);
  assert.deepStrictEqual(ops.filter((o) => o.type !== '-').map((o) => o.line), b);

  const A = a.map((x) => x + '\n').join('');
  const B = b.map((x) => x + '\n').join('');
  const { patch } = unifiedDiff(A, B);
  assert.strictEqual(patch ? applyPatch(A, patch) : A, B, `patch #${t}`);

  fs.writeFileSync(path.join(tmp, 'a.txt'), A);
  fs.writeFileSync(path.join(tmp, 'b.txt'), B);
  let numstat;
  try {
    numstat = execFileSync('git', ['-c', 'core.autocrlf=false', 'diff', '--no-index', '--minimal', '--numstat', 'a.txt', 'b.txt'], { cwd: tmp }).toString();
  } catch (e) {
    numstat = e.stdout.toString(); // code 1 = différences trouvées
  }
  const [added = 0, removed = 0] = numstat.trim() ? numstat.trim().split(/\s+/).map(Number) : [];
  assert.strictEqual(ops.filter((o) => o.type !== ' ').length, added + removed, `minimalité #${t}`);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✓ diff : 300 cas aléatoires (reconstruction, patch, minimalité)');
