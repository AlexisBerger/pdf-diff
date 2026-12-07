'use strict';

/**
 * Extraction du texte d'un PDF avec pdf.js, mis en forme ligne par ligne
 * pour pouvoir être comparé dans un éditeur de diff.
 */

const path = require('path');
const { pathToFileURL } = require('url');

let pdfjsPromise;

/**
 * pdf.js attend `DOMMatrix` (API navigateur) dès son chargement. L'hôte
 * d'extensions VS Code tourne sous Node, où elle n'existe pas : on fournit
 * une version 2D minimale, suffisante pour l'extraction de texte.
 */
function ensureDOMMatrix() {
  if (typeof globalThis.DOMMatrix !== 'undefined') return;
  class DOMMatrix {
    constructor(init) {
      const m = Array.isArray(init) || ArrayBuffer.isView(init) ? init
        : init && typeof init === 'object' ? [init.a, init.b, init.c, init.d, init.e, init.f]
        : [1, 0, 0, 1, 0, 0];
      [this.a, this.b, this.c, this.d, this.e, this.f] = Array.from(m).map((v) => Number(v ?? 0));
    }
    _set(a, b, c, d, e, f) { Object.assign(this, { a, b, c, d, e, f }); return this; }
    multiplySelf(o) {
      const m = new DOMMatrix(o);
      return this._set(
        this.a * m.a + this.c * m.b, this.b * m.a + this.d * m.b,
        this.a * m.c + this.c * m.d, this.b * m.c + this.d * m.d,
        this.a * m.e + this.c * m.f + this.e, this.b * m.e + this.d * m.f + this.f);
    }
    preMultiplySelf(o) {
      const m = new DOMMatrix(o);
      const r = m.multiplySelf(this);
      return this._set(r.a, r.b, r.c, r.d, r.e, r.f);
    }
    translateSelf(x = 0, y = 0) { return this.multiplySelf([1, 0, 0, 1, x, y]); }
    scaleSelf(sx = 1, sy = sx) { return this.multiplySelf([sx, 0, 0, sy, 0, 0]); }
    invertSelf() {
      const det = this.a * this.d - this.b * this.c;
      if (!det) return this._set(NaN, NaN, NaN, NaN, NaN, NaN);
      return this._set(this.d / det, -this.b / det, -this.c / det, this.a / det,
        (this.c * this.f - this.d * this.e) / det, (this.b * this.e - this.a * this.f) / det);
    }
    multiply(o) { return new DOMMatrix(this).multiplySelf(o); }
    translate(x, y) { return new DOMMatrix(this).translateSelf(x, y); }
    scale(sx, sy) { return new DOMMatrix(this).scaleSelf(sx, sy); }
    inverse() { return new DOMMatrix(this).invertSelf(); }
  }
  Object.defineProperty(globalThis, 'DOMMatrix', { value: DOMMatrix, configurable: true, writable: true });
}

/** Charge pdf.js (module ESM) une seule fois. */
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      ensureDOMMatrix();
      const pkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
      // Au chargement, pdf.js signale l'absence de @napi-rs/canvas (inutile ici) :
      // on masque ces avertissements sans conséquence.
      const orig = { log: console.log, warn: console.warn };
      for (const k of ['log', 'warn']) {
        console[k] = (...args) => {
          if (typeof args[0] === 'string' && args[0].startsWith('Warning:')) return;
          orig[k].apply(console, args);
        };
      }
      let lib;
      try {
        lib = await import(pathToFileURL(path.join(pkgDir, 'legacy', 'build', 'pdf.min.mjs')).href);
      } finally {
        Object.assign(console, orig);
      }
      lib.GlobalWorkerOptions.workerSrc = pathToFileURL(
        path.join(pkgDir, 'legacy', 'build', 'pdf.worker.min.mjs')
      ).href;
      return { lib, pkgDir };
    })();
    pdfjsPromise.catch(() => { pdfjsPromise = undefined; });
  }
  return pdfjsPromise;
}

/**
 * Dossier de ressources au format attendu par pdf.js sous Node : un chemin
 * qui se termine par « / » (pdf.js le vérifie), auquel il ajoute le nom du
 * fichier avant de le lire avec fs. Sous Windows on remplace donc les « \ »
 * par des « / » (C:/Users/...), que fs accepte aussi.
 */
function toFactoryUrl(dir, sep = path.sep) {
  return dir.split(sep).join('/').replace(/\/*$/, '/');
}

/**
 * @typedef {Object} ExtractOptions
 * @property {boolean} [pageMarkers=true]       Insère une ligne « ── Page N / M ── » entre les pages.
 * @property {boolean} [collapseWhitespace=true] Réduit les suites d'espaces à un seul espace.
 * @property {boolean} [removeBlankLines=false]  Supprime les lignes vides.
 * @property {boolean} [hideHeadersFooters=false] Retire les en-têtes et pieds de page répétés.
 * @property {number}  [headerFooterMargin=0.1]  Part de la hauteur de page, en haut et en bas, où les chercher.
 * @property {string}  [password]                Mot de passe éventuel du PDF.
 * @property {string}  [emptyPageText]           Texte affiché pour une page sans texte (PDF scanné…).
 */

/**
 * Transforme les éléments de texte d'une page en lignes positionnées.
 * On garde l'ordre du flux de contenu (respecte les colonnes) et on coupe
 * une ligne quand pdf.js signale une fin de ligne ou quand la position
 * verticale change nettement.
 * @returns {{text: string, x: number, y: number}[]} x, y : position du début de la ligne
 */
function itemsToPositionedLines(items) {
  const lines = [];
  let current = '';
  let start = null;
  let lastY = null;
  let lastEndX = null;
  let lastHeight = 0;

  const flush = () => {
    lines.push({ text: current, x: start ? start.x : 0, y: start ? start.y : 0 });
    current = '';
    start = null;
    lastEndX = null;
  };

  for (const item of items) {
    if (typeof item.str !== 'string') continue; // marqueurs de contenu
    const [, , c, d, x, y] = item.transform;
    const height = item.height || Math.hypot(c, d) || lastHeight || 10;

    if (lastY !== null && current !== '' && Math.abs(y - lastY) > Math.max(height, lastHeight) * 0.5) {
      flush();
    }

    if (item.str !== '') {
      // Espace implicite entre deux fragments séparés horizontalement, ou quand
      // le fragment suivant revient nettement vers la gauche (texte placé dans le désordre)
      const gap = lastEndX === null ? 0 : x - lastEndX;
      if (current !== '' && lastEndX !== null && (gap > height * 0.2 || gap < -height) &&
          !/\s$/.test(current) && !/^\s/.test(item.str)) {
        current += ' ';
      }
      if (!start) start = { x, y };
      current += item.str;
      lastEndX = x + (item.width || 0);
      lastY = y;
      lastHeight = height;
    }

    if (item.hasEOL) flush();
  }
  if (current !== '') flush();
  return lines;
}

/** Version texte seul de itemsToPositionedLines. */
function itemsToLines(items) {
  return itemsToPositionedLines(items).map((l) => l.text);
}

// « 3 », « - 3 - », « Page 3 », « p. 3 », « 3 / 12 », « Page 3 of 12 », « Seite 3 von 12 »…
const PAGE_NUMBER_RE = /^(?:(?:page|pages|p\.|pg\.?|seite|página|pagina|pagine)\s*)?[-–—(\[]?\s*\d+\s*[-–—)\]]?\s*(?:(?:\/|\||of|sur|de|von|di|é)\s*\d+)?$/i;

/** Clé de comparaison d'une ligne d'en-tête/pied de page : chiffres neutralisés. */
function headerFooterKey(text) {
  return text.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Retire les en-têtes et pieds de page.
 * Une ligne est retirée si elle se trouve dans la marge haute ou basse de sa
 * page (proportion `margin` de la hauteur) ET si :
 *  - c'est un simple numéro de page (« 3 », « Page 3 / 12 »…), ou
 *  - la même ligne (chiffres mis à part) se trouve dans la marge d'au moins
 *    une autre page — un titre courant, une date, une mention légale…
 * Une ligne de la marge qui n'apparaît qu'une fois (note de bas de page) est gardée.
 *
 * @param {{lines: {text: string, x: number, y: number}[], view: number[], rotate?: number}[]} pages
 *        view = [x0, y0, x1, y1] de la page (unités PDF)
 * @param {number} [margin=0.1]
 * @returns {string[][]} les lignes conservées de chaque page
 */
function removeHeadersFooters(pages, margin = 0.1) {
  const inMargin = pages.map((page) => {
    const [x0, y0, x1, y1] = page.view;
    // Page tournée de 90° / 270° : le haut et le bas de l'affichage correspondent à l'axe x.
    const sideways = Math.abs(page.rotate || 0) % 180 === 90;
    const lo = sideways ? x0 : y0;
    const hi = sideways ? x1 : y1;
    const band = (hi - lo) * margin;
    return page.lines.map((l) => {
      if (!l.text.trim()) return false;
      const v = sideways ? l.x : l.y;
      return v <= lo + band || v >= hi - band;
    });
  });

  // Nombre de pages où chaque ligne de marge apparaît
  const count = new Map();
  pages.forEach((page, p) => {
    const keys = new Set(page.lines.filter((_, i) => inMargin[p][i]).map((l) => headerFooterKey(l.text)));
    for (const k of keys) count.set(k, (count.get(k) || 0) + 1);
  });

  return pages.map((page, p) => page.lines
    .filter((l, i) => {
      if (!inMargin[p][i]) return true;
      const text = l.text.trim();
      if (PAGE_NUMBER_RE.test(text)) return false;
      return (count.get(headerFooterKey(text)) || 0) < 2;
    })
    .map((l) => l.text));
}

/**
 * Extrait le texte d'un PDF.
 * @param {Uint8Array|Buffer} data
 * @param {ExtractOptions} [options]
 * @returns {Promise<string>}
 */
async function extractText(data, options = {}) {
  const {
    pageMarkers = true,
    collapseWhitespace = true,
    removeBlankLines = false,
    hideHeadersFooters = false,
    headerFooterMargin = 0.1,
    password,
    emptyPageText = '[no extractable text on this page]',
  } = options;

  const { lib, pkgDir } = await loadPdfjs();
  // pdf.js peut détacher le buffer : on travaille sur une copie.
  const bytes = new Uint8Array(data.byteLength);
  bytes.set(data);

  const task = lib.getDocument({
    data: bytes,
    password,
    cMapUrl: toFactoryUrl(path.join(pkgDir, 'cmaps')),
    cMapPacked: true,
    standardFontDataUrl: toFactoryUrl(path.join(pkgDir, 'standard_fonts')),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });

  const doc = await task.promise;
  try {
    // 1. Lignes positionnées de chaque page
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent({ includeMarkedContent: false });
      pages.push({ lines: itemsToPositionedLines(content.items), view: page.view, rotate: page.rotate });
      page.cleanup();
    }

    // 2. En-têtes / pieds de page (nécessite de voir toutes les pages)
    const texts = hideHeadersFooters
      ? removeHeadersFooters(pages, headerFooterMargin)
      : pages.map((pg) => pg.lines.map((l) => l.text));

    // 3. Mise en forme
    const out = [];
    texts.forEach((raw, i) => {
      let lines = raw.map((l) => {
        let s = l.replace(/ /g, ' ');
        if (collapseWhitespace) s = s.replace(/[ \t]+/g, ' ').trim();
        else s = s.replace(/\s+$/, '');
        return s;
      });
      if (removeBlankLines) lines = lines.filter((l) => l !== '');
      if (!lines.some((l) => l !== '')) lines = [emptyPageText];

      if (pageMarkers) {
        if (i > 0) out.push('');
        out.push(`──────── Page ${i + 1} / ${doc.numPages} ────────`);
      }
      out.push(...lines);
    });
    return out.join('\n') + '\n';
  } finally {
    await task.destroy();
  }
}

/** Vrai si l'erreur vient d'un PDF protégé par mot de passe. */
function isPasswordError(err) {
  return !!err && err.name === 'PasswordException';
}

module.exports = { extractText, itemsToLines, itemsToPositionedLines, removeHeadersFooters, isPasswordError, toFactoryUrl };
