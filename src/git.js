'use strict';

/**
 * Petites fonctions autour de la CLI git (lecture seule).
 */

const { execFile } = require('child_process');
const path = require('path');

function git(cwd, args, { buffer = false } = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, {
      cwd,
      encoding: buffer ? 'buffer' : 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      windowsHide: true,
    }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr ? stderr.toString() : '';
        reject(err);
      } else {
        resolve(stdout);
      }
    });
  });
}

/**
 * Trouve le dépôt qui contient `filePath`.
 * @returns {Promise<{root: string, rel: string} | null>} rel = chemin relatif à la racine, séparé par « / ».
 */
async function repoInfo(filePath) {
  // Le fichier (voire son dossier) peut avoir été supprimé : on remonte
  // jusqu'au premier dossier existant.
  const fs = require('fs');
  let dir = path.dirname(filePath);
  while (!fs.existsSync(dir)) {
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  try {
    const out = await git(dir, ['rev-parse', '--show-toplevel', '--show-prefix']);
    const [root, prefix = ''] = out.split(/\r?\n/);
    const tail = path.relative(dir, filePath).split(path.sep).join('/');
    return { root: root.trim(), rel: prefix.trim() + tail };
  } catch {
    return null;
  }
}

/** Résout une révision en hash complet, ou null si elle n'existe pas (dépôt sans commit…). */
async function resolveRef(root, ref) {
  try {
    return (await git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])).trim() || null;
  } catch {
    return null;
  }
}

/**
 * Contenu d'un fichier à une révision donnée (ref vide = index).
 * @returns {Promise<Buffer|null>} null si le fichier n'existe pas à cette révision.
 */
async function showFile(root, ref, rel) {
  try {
    return await git(root, ['show', `${ref}:${rel}`], { buffer: true });
  } catch (err) {
    if (/does not exist|exists on disk, but not in|bad revision|invalid object name|unknown revision/i.test(err.stderr || '')) {
      return null;
    }
    throw new Error((err.stderr || err.message).trim());
  }
}

/**
 * Historique d'un fichier (suit les renommages).
 * @returns {Promise<{hash: string, short: string, date: string, author: string, subject: string, path: string}[]>}
 */
async function fileLog(root, rel, max = 200) {
  const SEP_REC = '\x1e';
  const SEP_FLD = '\x1f';
  const out = await git(root, [
    'log', '--follow', `-n${max}`, '--date=short', '--name-only',
    `--format=${SEP_REC}%H${SEP_FLD}%h${SEP_FLD}%ad${SEP_FLD}%an${SEP_FLD}%s`,
    '--', rel,
  ]);
  return out.split(SEP_REC).filter((r) => r.trim()).map((rec) => {
    const [head, ...rest] = rec.split(/\r?\n/);
    const [hash, short, date, author, subject] = head.split(SEP_FLD);
    const file = rest.map((l) => l.trim()).filter(Boolean).pop() || rel;
    return { hash, short, date, author, subject, path: file };
  });
}

module.exports = { repoInfo, resolveRef, showFile, fileLog };
