# PDF Git Diff

[![CI](https://github.com/AlexisBerger/pdf-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexisBerger/pdf-diff/actions/workflows/ci.yml)

Compare des fichiers PDF **ligne à ligne, façon `git diff`**, directement dans VS Code.

L'extension extrait le texte de chaque PDF (avec [pdf.js](https://mozilla.github.io/pdf.js/)) et l'ouvre dans l'éditeur de différences natif de VS Code : côte à côte ou inline, avec surlignage mot à mot, navigation entre les modifications (`F7` / `Maj+F7`), etc. Un clic suffit ensuite pour obtenir un vrai patch unifié `+/-`.

## Fonctionnalités

| Commande | Où la trouver | Ce qu'elle fait |
|---|---|---|
| **Comparer des PDF…** | Clic droit sur un ou deux PDF dans l'explorateur, palette de commandes | Compare deux fichiers PDF. Avec deux PDF sélectionnés (Ctrl/Cmd+clic), la comparaison s'ouvre directement. |
| **Sélectionner le PDF pour comparer** puis **Comparer le PDF avec la sélection** | Clic droit dans l'explorateur ou sur l'onglet | Même principe que la comparaison de fichiers intégrée à VS Code. |
| **Comparer le PDF avec HEAD** | Panneau Git (bouton sur la ligne du PDF modifié), titre de l'éditeur, explorateur | Dernier commit ↔ fichier actuel. |
| **Comparer le PDF avec une révision…** | Panneau Git, explorateur, onglet | Choisissez un commit dans l'historique du fichier (les renommages sont suivis). |
| **Comparer deux révisions du PDF…** | Palette de commandes | Deux commits quelconques entre eux. |
| **Afficher en patch unifié (git diff)** | Bouton dans la barre de titre d'une comparaison PDF | Ouvre le patch `diff` coloré (`@@ … @@ Page N / M`, lignes `+` / `-`). |

Autres détails :

- Séparateurs `──── Page N / M ────` pour savoir où se trouve chaque modification (et rappelés dans les en-têtes `@@` du patch).
- Les comparaisons ouvertes se mettent à jour quand le PDF change sur le disque.
- PDF protégés par mot de passe : il est demandé à l'ouverture.
- Les pages sans texte (scans) sont signalées par `[aucun texte extractible sur cette page]`.
- Interface en français et en anglais (suit la langue de VS Code).

## Installation

**Depuis le fichier `.vsix`** :

- Dans VS Code : vue Extensions → menu `…` → *Installer à partir de VSIX…* → choisir `pdf-git-diff-1.0.0.vsix` ;
- ou en ligne de commande : `code --install-extension pdf-git-diff-1.0.0.vsix`.

Nécessite VS Code 1.101 ou plus récent, et Git dans le `PATH` pour les comparaisons de révisions.

**Depuis les sources** :

```bash
npm install
npx @vscode/vsce package     # produit pdf-git-diff-1.0.0.vsix
```

Pour déboguer : ouvrez le dossier dans VS Code et lancez `F5` (*Run Extension*). Tests : `npm test`.

## Intégration continue

Le workflow `.github/workflows/ci.yml` :

- à chaque push sur `main` et à chaque pull request : vérification de syntaxe, tests, puis construction du `.vsix` (téléchargeable dans l'onglet *Actions*, section *Artifacts*) ;
- à chaque tag `vX.Y.Z` : crée en plus une Release GitHub avec le `.vsix` en pièce jointe. Le tag doit correspondre à la version de `package.json`.

```bash
# publier une nouvelle version
npm version patch      # met à jour package.json et crée le tag
git push --follow-tags
```

## Réglages

| Réglage | Défaut | Rôle |
|---|---|---|
| `pdfDiff.view` | `diffEditor` | `diffEditor` : éditeur de différences de VS Code. `unifiedPatch` : ouvre directement le patch façon `git diff`. |
| `pdfDiff.pageMarkers` | `true` | Ajoute les lignes « Page N / M ». |
| `pdfDiff.collapseWhitespace` | `true` | Ignore les écarts d'espacement dus à la mise en page. |
| `pdfDiff.removeBlankLines` | `false` | Supprime les lignes vides. |
| `pdfDiff.patchContextLines` | `3` | Lignes de contexte autour des modifications dans le patch. |

Astuce : pour passer de côte à côte à inline, utilisez le bouton `…` de l'éditeur de différences ou le réglage `diffEditor.renderSideBySide`.

## Limites

- Seul le **texte** est comparé : un changement de police, de couleur, d'image ou de mise en page sans effet sur le texte n'apparaît pas.
- Les PDF scannés (images sans couche texte) n'ont rien à comparer ; passez-les d'abord à l'OCR (ex. `ocrmypdf`).
- L'ordre des lignes suit le flux interne du PDF ; sur certaines mises en page complexes (colonnes, tableaux), il peut différer de l'ordre de lecture.

## Bonus : `git diff` dans le terminal

Pour que `git diff`, `git log -p` ou `git show` affichent aussi le texte des PDF en ligne de commande (sans l'extension), avec `pdftotext` (paquet *poppler-utils*) :

```bash
# .gitattributes du dépôt
echo '*.pdf diff=pdf' >> .gitattributes

# configuration git (globale ou du dépôt)
git config --global diff.pdf.textconv "sh -c 'pdftotext -layout \"\$0\" -'"
git config --global diff.pdf.cachetextconv true
```

## Licence

MIT. Embarque pdf.js (Apache-2.0, © Mozilla Foundation).
