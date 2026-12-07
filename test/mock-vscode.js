'use strict';
// Faux module `vscode`, juste assez pour exercer l'extension sous Node.

const fs = require('fs');
const pathMod = require('path');

class Uri {
  constructor(scheme, p, query = '') { this.scheme = scheme; this.path = p; this.query = query; }
  // Comme VS Code : path toujours en « / » (« /c:/Users/... » sous Windows),
  // fsPath au format du système.
  get fsPath() {
    if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(this.path)) return this.path.slice(1).replace(/\//g, '\\');
    return this.path;
  }
  static from({ scheme, path, query = '' }) { return new Uri(scheme, path, query); }
  static file(p) {
    let q = p.replace(/\\/g, '/');
    if (/^[a-zA-Z]:/.test(q)) q = '/' + q;
    return new Uri('file', q);
  }
  static parse(s) {
    const m = /^([a-z0-9+.-]+):([^?]*)(?:\?(.*))?$/i.exec(s);
    return new Uri(m[1], decodeURIComponent(m[2]), m[3] ? decodeURIComponent(m[3]) : '');
  }
  toString() { return `${this.scheme}:${encodeURIComponent(this.path).replace(/%2F/g, '/')}${this.query ? '?' + encodeURIComponent(this.query) : ''}`; }
}

class EventEmitter {
  constructor() { this.listeners = []; this.event = (l) => { this.listeners.push(l); return { dispose() {} }; }; }
  fire(e) { this.listeners.forEach((l) => l(e)); }
  dispose() {}
}

class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }

const log = [];
const commands = new Map();
const settings = {};
const configListeners = [];
const answers = { openDialog: [], quickPick: [], inputBox: [] };
let activeTab;
let lang = 'en';
let bundle = {};

const format = (msg, args) => msg.replace(/\{(\d+)\}/g, (_, i) => String(args[i]));

const vscode = {
  Uri, EventEmitter, TabInputTextDiff,
  ProgressLocation: { Notification: 15 },
  ConfigurationTarget: { Global: 1, Workspace: 2 },
  env: { get language() { return lang; } },
  l10n: { t: (msg, ...args) => format(bundle[msg] || msg, args) },
  commands: {
    registerCommand(id, fn) { commands.set(id, fn); return { dispose() {} }; },
    async executeCommand(id, ...args) {
      log.push({ cmd: id, args });
      if (commands.has(id)) return commands.get(id)(...args);
    },
  },
  workspace: {
    isTrusted: true,
    textDocuments: [],
    providers: {},
    getConfiguration: () => ({
      get: (k, d) => (k in settings ? settings[k] : d),
      inspect: () => ({}),
      async update(k, v) { settings[k] = v; for (const l of configListeners) l({ affectsConfiguration: (s) => s === 'pdfDiff' }); },
    }),
    fs: {
      async readFile(uri) {
        try { return new Uint8Array(fs.readFileSync(uri.fsPath)); } catch (e) { const err = new Error('nf'); err.code = 'FileNotFound'; throw err; }
      },
    },
    registerTextDocumentContentProvider(scheme, p) { this.providers[scheme] = p; return { dispose() {} }; },
    createFileSystemWatcher() { const w = { onDidChange() {}, onDidCreate() {}, onDidDelete() {}, dispose() {} }; return w; },
    onDidChangeConfiguration(l) { configListeners.push(l); return { dispose() {} }; },
    asRelativePath(uri) { return pathMod.basename(uri.fsPath); },
    async openTextDocument(opts) { log.push({ openDoc: opts }); return opts; },
  },
  window: {
    tabGroups: { get activeTabGroup() { return { activeTab }; } },
    async withProgress(_o, fn) { return fn(); },
    showInformationMessage(m) { log.push({ info: m }); },
    showErrorMessage(m) { log.push({ error: m }); },
    showWarningMessage(m) { log.push({ warn: m }); },
    setStatusBarMessage(m) { log.push({ status: m }); },
    async showOpenDialog() { return answers.openDialog.shift(); },
    async showQuickPick(items, o) { const f = answers.quickPick.shift(); log.push({ quickPick: o.title, items: items.map((i) => i.label + ' ' + (i.description || '')) }); return f ? f(items) : undefined; },
    async showInputBox(o) { log.push({ inputBox: o.prompt }); return answers.inputBox.shift(); },
    async showTextDocument(d) { return d; },
  },
};

module.exports = {
  vscode, log, commands, settings, answers,
  setActiveTab(t) { activeTab = t; },
  setLanguage(l, b) { lang = l; bundle = b || {}; },
};
