'use strict';

const vscode = require('vscode');
const path = require('path');
const crypto = require('crypto');
const { extractText, isPasswordError } = require('./pdfText');
const { unifiedDiff } = require('./diff');
const git = require('./git');

const SCHEME = 'pdf-diff';
const t = (...args) => vscode.l10n.t(...args);

/**
 * Une « source » décrit d'où vient le PDF affiché dans un côté du diff :
 *  - { k: 'file',  uri }                     fichier sur disque
 *  - { k: 'git',   root, ref, rel, short }   fichier à une révision git
 *  - { k: 'empty', note }                    côté vide (fichier inexistant…)
 * Elle est sérialisée dans la query de l'URI `pdf-diff:`.
 */

function isPdf(uri) {
  return !!uri && /\.pdf$/i.test(uri.path);
}

function makeUri(src, label) {
  const safe = label.replace(/[\\/]/g, '∕');
  return vscode.Uri.from({ scheme: SCHEME, path: `/${safe}.txt`, query: JSON.stringify(src) });
}

function parseSrc(uri) {
  try { return JSON.parse(uri.query); } catch { return undefined; }
}

function labelOf(uri) {
  return path.posix.basename(uri.path).replace(/\.txt$/, '').replace(/∕/g, '/');
}

function config() {
  const c = vscode.workspace.getConfiguration('pdfDiff');
  return {
    pageMarkers: c.get('pageMarkers', true),
    collapseWhitespace: c.get('collapseWhitespace', true),
    removeBlankLines: c.get('removeBlankLines', false),
    hideHeadersFooters: c.get('hideHeadersFooters', false),
    headerFooterMargin: c.get('headerFooterMargin', 10),
    view: c.get('view', 'diffEditor'),
    patchContextLines: c.get('patchContextLines', 3),
  };
}

// ---------------------------------------------------------------------------
// Fournisseur de contenu : PDF -> texte
// ---------------------------------------------------------------------------

class PdfTextProvider {
  constructor() {
    this._onDidChange = new vscode.EventEmitter();
    this.onDidChange = this._onDidChange.event;
    /** @type {Map<string, Promise<string>>} clé = sha1 du PDF + options */
    this._cache = new Map();
    /** @type {Map<string, string>} mots de passe saisis, par sha1 */
    this._passwords = new Map();
  }

  dispose() { this._onDidChange.dispose(); }

  clearCache() { this._cache.clear(); }

  refresh(uri) { this._onDidChange.fire(uri); }

  async provideTextDocumentContent(uri) {
    const src = parseSrc(uri);
    if (!src) return t('[invalid PDF diff URI]') + '\n';
    try {
      return await this.getText(src, labelOf(uri));
    } catch (err) {
      return t('⚠ Could not extract text from this PDF: {0}', err && err.message ? err.message : String(err)) + '\n';
    }
  }

  async _readBytes(src) {
    if (src.k === 'file') {
      try {
        return await vscode.workspace.fs.readFile(vscode.Uri.parse(src.uri));
      } catch (err) {
        if (err && (err.code === 'FileNotFound' || err.code === 'ENOENT')) return null;
        throw err;
      }
    }
    if (src.k === 'git') return git.showFile(src.root, src.ref, src.rel);
    return null;
  }

  /** Texte extrait d'une source (avec cache). */
  async getText(src, label = '') {
    if (src.k === 'empty') return src.note + '\n';

    const bytes = await this._readBytes(src);
    if (!bytes) {
      return (src.k === 'git'
        ? t('[file does not exist at revision {0}]', src.short)
        : t('[file does not exist]')) + '\n';
    }

    const opts = config();
    const sha = crypto.createHash('sha1').update(bytes).digest('hex');
    const key = `${sha}|${opts.pageMarkers}|${opts.collapseWhitespace}|${opts.removeBlankLines}|${opts.hideHeadersFooters}|${opts.headerFooterMargin}|${vscode.env.language}`;

    let pending = this._cache.get(key);
    if (!pending) {
      pending = this._extract(bytes, sha, opts, label);
      this._cache.set(key, pending);
      pending.catch(() => this._cache.delete(key));
      // Cache borné : on oublie les plus anciennes entrées
      while (this._cache.size > 30) this._cache.delete(this._cache.keys().next().value);
    }
    return pending;
  }

  async _extract(bytes, sha, opts, label) {
    const base = {
      pageMarkers: opts.pageMarkers,
      collapseWhitespace: opts.collapseWhitespace,
      removeBlankLines: opts.removeBlankLines,
      hideHeadersFooters: opts.hideHeadersFooters,
      headerFooterMargin: Math.min(Math.max(Number(opts.headerFooterMargin) || 0, 0), 40) / 100,
      emptyPageText: t('[no extractable text on this page]'),
    };
    for (;;) {
      try {
        return await extractText(bytes, { ...base, password: this._passwords.get(sha) });
      } catch (err) {
        if (!isPasswordError(err)) throw err;
        const password = await vscode.window.showInputBox({
          title: t('Password-protected PDF'),
          prompt: this._passwords.has(sha)
            ? t('Incorrect password. Enter the password for {0}', label)
            : t('Enter the password for {0}', label),
          password: true,
          ignoreFocusOut: true,
        });
        if (password === undefined) return t('[password-protected PDF: no password entered]') + '\n';
        this._passwords.set(sha, password);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Ouverture d'un diff
// ---------------------------------------------------------------------------

/**
 * @param {PdfTextProvider} provider
 */
async function openDiff(provider, left, leftLabel, right, rightLabel) {
  const leftUri = makeUri(left, leftLabel);
  const rightUri = makeUri(right, rightLabel);
  const title = `${leftLabel} ↔ ${rightLabel}`;

  // Extraction en amont, avec indicateur de progression (les gros PDF peuvent prendre du temps)
  const [leftText, rightText] = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: t('Extracting text from PDFs…') },
    () => Promise.all([
      provider.getText(left, leftLabel).catch((e) => t('⚠ Could not extract text from this PDF: {0}', e.message) + '\n'),
      provider.getText(right, rightLabel).catch((e) => t('⚠ Could not extract text from this PDF: {0}', e.message) + '\n'),
    ])
  );

  if (config().view === 'unifiedPatch') {
    return showPatch(leftText, leftLabel, rightText, rightLabel);
  }
  if (leftText === rightText) {
    vscode.window.showInformationMessage(t('The text of both PDFs is identical.'));
  }
  return vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, title, { preview: false });
}

async function showPatch(leftText, leftLabel, rightText, rightLabel) {
  const { patch, added, removed } = unifiedDiff(leftText, rightText, {
    oldLabel: `a/${leftLabel}`,
    newLabel: `b/${rightLabel}`,
    context: config().patchContextLines,
    header: [`diff --pdf "a/${leftLabel}" "b/${rightLabel}"`],
  });
  if (!patch) {
    vscode.window.showInformationMessage(t('The text of both PDFs is identical.'));
    return;
  }
  const summary = t('{0} line(s) added, {1} line(s) removed', added, removed);
  const doc = await vscode.workspace.openTextDocument({ language: 'diff', content: `# ${summary}\n${patch}` });
  return vscode.window.showTextDocument(doc, { preview: false });
}

// ---------------------------------------------------------------------------
// Résolution des arguments des commandes
// ---------------------------------------------------------------------------

/** URI du PDF visé : argument du menu, élément SCM, onglet actif, ou boîte de dialogue. */
async function resolveTargetUri(arg, prompt) {
  if (arg instanceof vscode.Uri) return arg;
  if (arg && arg.resourceUri instanceof vscode.Uri) return arg.resourceUri; // élément du panneau Git

  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = tab && tab.input;
  let candidate;
  if (input instanceof vscode.TabInputTextDiff) candidate = input.modified;
  else if (input && input.uri instanceof vscode.Uri) candidate = input.uri;
  if (candidate && candidate.scheme === SCHEME) {
    const src = parseSrc(candidate);
    candidate = src && src.k === 'file' ? vscode.Uri.parse(src.uri) : undefined;
  }
  if (isPdf(candidate)) return candidate;

  return pickPdf(prompt || t('Select a PDF file'));
}

async function pickPdf(title, many = false) {
  const res = await vscode.window.showOpenDialog({
    title,
    canSelectMany: many,
    openLabel: t('Select'),
    filters: { PDF: ['pdf', 'PDF'] },
  });
  if (!res || res.length === 0) return undefined;
  return many ? res : res[0];
}

function fileSrc(uri) {
  return { k: 'file', uri: uri.toString() };
}

function displayName(uri) {
  return vscode.workspace.asRelativePath(uri, false);
}

/** Infos git pour un fichier local, ou message d'erreur. */
async function requireRepo(uri) {
  if (!vscode.workspace.isTrusted) {
    vscode.window.showWarningMessage(t('Git comparisons are disabled in untrusted workspaces.'));
    return null;
  }
  if (uri.scheme !== 'file') {
    vscode.window.showErrorMessage(t('Git comparison is only available for local files.'));
    return null;
  }
  const info = await git.repoInfo(uri.fsPath).catch(() => null);
  if (!info) {
    vscode.window.showErrorMessage(t('{0} is not inside a Git repository (or Git is not installed).', path.basename(uri.fsPath)));
    return null;
  }
  return info;
}

async function pickRevision(info, title, extraItems = []) {
  let log;
  try {
    log = await git.fileLog(info.root, info.rel);
  } catch (err) {
    vscode.window.showErrorMessage(t('Could not read Git history: {0}', err.message));
    return undefined;
  }
  if (log.length === 0 && extraItems.length === 0) {
    vscode.window.showInformationMessage(t('This file has no Git history yet.'));
    return undefined;
  }
  const items = [
    ...extraItems,
    ...log.map((c) => ({
      label: `$(git-commit) ${c.short}`,
      description: c.subject,
      detail: `${c.date} · ${c.author}${c.path !== info.rel ? ' · ' + c.path : ''}`,
      commit: c,
    })),
  ];
  return vscode.window.showQuickPick(items, { title, placeHolder: t('Search by message, author or hash'), matchOnDescription: true, matchOnDetail: true });
}

function gitSrc(info, commit) {
  return { k: 'git', root: info.root, ref: commit.hash, rel: commit.path, short: commit.short };
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------

function activate(context) {
  const provider = new PdfTextProvider();
  let selected; // PDF mis de côté par « Sélectionner pour comparer »

  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      vscode.window.showErrorMessage(t('PDF Diff: {0}', err && err.message ? err.message : String(err)));
    }
  }));

  context.subscriptions.push(
    provider,
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, provider)
  );

  // Comparer deux PDF (multi-sélection dans l'explorateur, ou boîtes de dialogue)
  reg('pdfDiff.compareFiles', async (arg, all) => {
    let pair = Array.isArray(all) ? all.filter(isPdf) : [];
    if (pair.length < 2) {
      const first = arg instanceof vscode.Uri && isPdf(arg) ? arg : undefined;
      if (first) {
        const second = await pickPdf(t('Select the PDF to compare with {0}', path.posix.basename(first.path)));
        if (!second) return;
        pair = [first, second];
      } else {
        const picked = await pickPdf(t('Select two PDF files (original, then modified)'), true);
        if (!picked) return;
        pair = picked.slice(0, 2);
        if (pair.length < 2) {
          const second = await pickPdf(t('Select the PDF to compare with {0}', path.posix.basename(pair[0].path)));
          if (!second) return;
          pair.push(second);
        }
      }
    }
    const [a, b] = pair;
    await openDiff(provider, fileSrc(a), displayName(a), fileSrc(b), displayName(b));
  });

  reg('pdfDiff.selectForCompare', async (arg) => {
    const uri = await resolveTargetUri(arg);
    if (!uri) return;
    selected = uri;
    await vscode.commands.executeCommand('setContext', 'pdfDiff.hasSelection', true);
    vscode.window.setStatusBarMessage(t('PDF selected for comparison: {0}', path.posix.basename(uri.path)), 4000);
  });

  reg('pdfDiff.compareWithSelected', async (arg) => {
    if (!selected) {
      vscode.window.showInformationMessage(t('First use "Select PDF for Compare" on another PDF.'));
      return;
    }
    const uri = await resolveTargetUri(arg);
    if (!uri) return;
    await openDiff(provider, fileSrc(selected), displayName(selected), fileSrc(uri), displayName(uri));
  });

  // HEAD ↔ copie de travail (aussi utilisé depuis le panneau Git)
  reg('pdfDiff.compareWithHead', async (arg) => {
    const uri = await resolveTargetUri(arg, t('Select a PDF file in a Git repository'));
    if (!uri) return;
    const info = await requireRepo(uri);
    if (!info) return;
    const name = path.posix.basename(uri.path);
    const head = await git.resolveRef(info.root, 'HEAD');
    const left = head
      ? { k: 'git', root: info.root, ref: head, rel: info.rel, short: 'HEAD' }
      : { k: 'empty', note: t('[no commit yet]') };
    await openDiff(provider, left, `${name} (HEAD)`, fileSrc(uri), t('{0} (Working Tree)', name));
  });

  // Révision au choix ↔ copie de travail
  reg('pdfDiff.compareWithRevision', async (arg) => {
    const uri = await resolveTargetUri(arg, t('Select a PDF file in a Git repository'));
    if (!uri) return;
    const info = await requireRepo(uri);
    if (!info) return;
    const name = path.posix.basename(uri.path);
    const pick = await pickRevision(info, t('Compare {0} (Working Tree) with…', name));
    if (!pick) return;
    await openDiff(provider, gitSrc(info, pick.commit), `${name} (${pick.commit.short})`, fileSrc(uri), t('{0} (Working Tree)', name));
  });

  // Deux révisions entre elles
  reg('pdfDiff.compareRevisions', async (arg) => {
    const uri = await resolveTargetUri(arg, t('Select a PDF file in a Git repository'));
    if (!uri) return;
    const info = await requireRepo(uri);
    if (!info) return;
    const name = path.posix.basename(uri.path);
    const base = await pickRevision(info, t('{0}: select the base (older) revision', name));
    if (!base) return;
    const working = { label: `$(file) ${t('Working Tree')}`, description: t('current file on disk'), working: true };
    const other = await pickRevision(info, t('{0}: compare {1} with…', name, base.commit.short), [working]);
    if (!other) return;
    const right = other.working ? fileSrc(uri) : gitSrc(info, other.commit);
    const rightLabel = other.working ? t('{0} (Working Tree)', name) : `${name} (${other.commit.short})`;
    await openDiff(provider, gitSrc(info, base.commit), `${name} (${base.commit.short})`, right, rightLabel);
  });

  // Diff ouvert -> patch unifié façon `git diff`
  reg('pdfDiff.showUnifiedPatch', async () => {
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    const input = tab && tab.input;
    if (!(input instanceof vscode.TabInputTextDiff) || input.original.scheme !== SCHEME || input.modified.scheme !== SCHEME) {
      vscode.window.showInformationMessage(t('Open a PDF comparison first.'));
      return;
    }
    const [a, b] = await Promise.all([
      provider.provideTextDocumentContent(input.original),
      provider.provideTextDocumentContent(input.modified),
    ]);
    await showPatch(a, labelOf(input.original), b, labelOf(input.modified));
  });

  // Bouton de la barre de titre : masque / réaffiche les en-têtes et pieds de page
  reg('pdfDiff.toggleHeadersFooters', async () => {
    const c = vscode.workspace.getConfiguration('pdfDiff');
    const next = !c.get('hideHeadersFooters', false);
    // Réglage de l'espace de travail s'il y en a un, sinon réglage utilisateur
    const target = c.inspect('hideHeadersFooters')?.workspaceValue !== undefined
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;
    await c.update('hideHeadersFooters', next, target);
    vscode.window.setStatusBarMessage(next ? t('PDF headers and footers hidden') : t('PDF headers and footers shown'), 3000);
  });

  // Rafraîchit les diffs ouverts quand un PDF change sur disque…
  const refreshFile = (fileUri) => {
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme !== SCHEME) continue;
      const src = parseSrc(doc.uri);
      if (src && src.k === 'file' && src.uri === fileUri.toString()) provider.refresh(doc.uri);
    }
  };
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{pdf,PDF}');
  watcher.onDidChange(refreshFile);
  watcher.onDidCreate(refreshFile);
  watcher.onDidDelete(refreshFile);
  context.subscriptions.push(watcher);

  // … ou quand les réglages d'extraction changent
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration('pdfDiff')) return;
    provider.clearCache();
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme === SCHEME) provider.refresh(doc.uri);
    }
  }));
}

function deactivate() {}

module.exports = { activate, deactivate };
