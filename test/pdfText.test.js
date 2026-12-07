'use strict';
// Chemins des ressources pdf.js (cmaps, polices) : doivent finir par « / », y compris sous Windows.

const assert = require('assert');
const { toFactoryUrl } = require('../src/pdfText');

assert.strictEqual(
  toFactoryUrl('C:\\Users\\me\\.vscode\\extensions\\local.pdf-git-diff-1.0.1\\node_modules\\pdfjs-dist\\cmaps', '\\'),
  'C:/Users/me/.vscode/extensions/local.pdf-git-diff-1.0.1/node_modules/pdfjs-dist/cmaps/'
);
assert.strictEqual(toFactoryUrl('/home/me/ext/node_modules/pdfjs-dist/cmaps', '/'), '/home/me/ext/node_modules/pdfjs-dist/cmaps/');
assert.strictEqual(toFactoryUrl('/a/b/', '/'), '/a/b/');
console.log('✓ chemins des ressources pdf.js (Windows et POSIX)');
