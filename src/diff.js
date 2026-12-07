'use strict';

/**
 * Diff ligne à ligne (algorithme de Myers) et rendu au format « git diff » unifié.
 */

/**
 * Calcule la suite d'opérations pour passer de `a` à `b`.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {{type: ' '|'-'|'+', line: string}[]}
 */
function diffLines(a, b) {
  // On retire le préfixe et le suffixe communs pour réduire le travail.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ type: ' ', line: a[i] });
  ops.push(...myers(midA, midB));
  for (let i = endA; i < a.length; i++) ops.push({ type: ' ', line: a[i] });
  return ops;
}

function myers(a, b) {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((line) => ({ type: '+', line }));
  if (m === 0) return a.map((line) => ({ type: '-', line }));

  const max = n + m;
  const offset = max;
  let v = new Int32Array(2 * max + 2);
  const trace = [];

  let found = false;
  for (let d = 0; d <= max && !found; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1];
      } else {
        x = v[offset + k - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) { found = true; break; }
    }
  }

  // Remontée de la trace pour reconstruire le chemin
  const ops = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const vd = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && vd[offset + k - 1] < vd[offset + k + 1])) prevK = k + 1;
    else prevK = k - 1;
    const prevX = vd[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ type: ' ', line: a[x - 1] }); x--; y--; }
    if (d > 0) {
      if (x === prevX) ops.push({ type: '+', line: b[y - 1] });
      else ops.push({ type: '-', line: a[x - 1] });
    }
    x = prevX;
    y = prevY;
  }
  return ops.reverse();
}

function splitLines(text) {
  const lines = text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Produit un patch au format unifié (comme `git diff`).
 * @param {string} oldText
 * @param {string} newText
 * @param {{oldLabel?: string, newLabel?: string, context?: number, header?: string[]}} [opts]
 * @returns {{patch: string, added: number, removed: number}}
 */
function unifiedDiff(oldText, newText, opts = {}) {
  const { oldLabel = 'a', newLabel = 'b', context = 3, header = [] } = opts;
  const ops = diffLines(splitLines(oldText), splitLines(newText));

  let added = 0;
  let removed = 0;
  for (const op of ops) {
    if (op.type === '+') added++;
    else if (op.type === '-') removed++;
  }

  const out = [...header, `--- ${oldLabel}`, `+++ ${newLabel}`];
  if (added === 0 && removed === 0) return { patch: '', added, removed };

  // Numéros de ligne de chaque opération
  const pos = [];
  let oa = 1;
  let ob = 1;
  for (const op of ops) {
    pos.push({ a: oa, b: ob });
    if (op.type !== '+') oa++;
    if (op.type !== '-') ob++;
  }

  let i = 0;
  while (i < ops.length) {
    // Prochain changement
    while (i < ops.length && ops[i].type === ' ') i++;
    if (i >= ops.length) break;

    let hunkStart = Math.max(0, i - context);
    let j = i;
    // Étend le bloc tant que deux changements sont séparés par <= 2*context lignes
    for (;;) {
      while (j < ops.length && ops[j].type !== ' ') j++;
      let k = j;
      while (k < ops.length && ops[k].type === ' ') k++;
      if (k < ops.length && k - j <= context * 2) { j = k; continue; }
      break;
    }
    const hunkEnd = Math.min(ops.length, j + context);

    const slice = ops.slice(hunkStart, hunkEnd);
    const aCount = slice.filter((o) => o.type !== '+').length;
    const bCount = slice.filter((o) => o.type !== '-').length;
    const aStart = aCount === 0 ? pos[hunkStart].a - 1 : pos[hunkStart].a;
    const bStart = bCount === 0 ? pos[hunkStart].b - 1 : pos[hunkStart].b;
    const fmt = (s, c) => (c === 1 ? `${s}` : `${s},${c}`);

    // Comme git : on rappelle le dernier marqueur de page avant le bloc
    let section = '';
    for (let p = hunkStart; p >= 0; p--) {
      if (ops[p].type !== '+' && /^─+ Page \d+/.test(ops[p].line)) { section = ' ' + ops[p].line.replace(/─/g, '').trim(); break; }
    }
    out.push(`@@ -${fmt(aStart, aCount)} +${fmt(bStart, bCount)} @@${section}`);
    for (const op of slice) out.push(op.type + op.line);
    i = hunkEnd;
  }

  return { patch: out.join('\n') + '\n', added, removed };
}

module.exports = { diffLines, unifiedDiff, splitLines };
