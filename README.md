# PDF Git Diff

[![CI](https://github.com/AlexisBerger/pdf-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexisBerger/pdf-diff/actions/workflows/ci.yml)

Compare PDF files **line by line, `git diff` style**, right inside VS Code.

The extension extracts the text of each PDF (using [pdf.js](https://mozilla.github.io/pdf.js/)) and opens it in VS Code's native diff editor: side by side or inline, with word-level highlights, jumping between changes (`F7` / `Shift+F7`), and so on. One click turns the comparison into a real unified `+/-` patch.

## Features

| Command | Where to find it | What it does |
|---|---|---|
| **Compare PDFs…** | Right-click one or two PDFs in the Explorer, Command Palette | Compares two PDF files. With two PDFs selected (Ctrl/Cmd+click), the comparison opens right away. |
| **Select PDF for Compare**, then **Compare PDF with Selected** | Right-click in the Explorer or on an editor tab | Same workflow as VS Code's built-in file comparison. |
| **Compare PDF with HEAD** | Source Control panel (button on the modified PDF's row), editor title bar, Explorer | Last commit ↔ current file. |
| **Compare PDF with Revision…** | Source Control panel, Explorer, editor tab | Pick a commit from the file's history (renames are followed). |
| **Compare Two Revisions of PDF…** | Command Palette | Any two commits against each other. |
| **Show as Unified Patch (git diff)** | Button in the title bar of a PDF comparison | Opens a colored `diff` patch (`@@ … @@ Page N / M` headers, `+` / `-` lines). |
| **Hide/Show Headers and Footers** | Button in the title bar of a PDF comparison | Toggles `pdfDiff.hideHeadersFooters` and refreshes the open comparisons. |

Also:

- `──── Page N / M ────` separators show where each change is (and are repeated in the patch's `@@` hunk headers).
- Open comparisons refresh automatically when the PDF changes on disk.
- Password-protected PDFs: you are prompted for the password.
- Pages without text (scans) are flagged as `[no extractable text on this page]`.
- English and French UI (follows VS Code's display language).

## Installation

**From the `.vsix` file:**

- In VS Code: Extensions view → `…` menu → *Install from VSIX…* → pick the `.vsix` file;
- or from the command line: `code --install-extension pdf-git-diff-1.0.0.vsix`.

Release builds are attached to each [GitHub Release](https://github.com/AlexisBerger/pdf-diff/releases); every CI run also publishes the `.vsix` as a build artifact.

Requires VS Code 1.101 or later, and Git on your `PATH` for revision comparisons.

**From source:**

```bash
npm install
npx @vscode/vsce package     # produces pdf-git-diff-1.0.0.vsix
```

To debug, open the folder in VS Code and press `F5` (*Run Extension*). Run the tests with `npm test`.

## Continuous integration

The `.github/workflows/ci.yml` workflow:

- on every push to `main` and every pull request: syntax check, tests, then builds the `.vsix` (downloadable from the run's *Artifacts* section in the *Actions* tab);
- on every version tag (`v1.2.3` or `1.2.3`): also attaches the `.vsix` to the GitHub Release, creating the release if it doesn't exist yet. The tag must match the version in `package.json`.

```bash
# release a new version
npm version patch      # bumps package.json and creates the tag
git push --follow-tags
```

## Settings

| Setting | Default | Description |
|---|---|---|
| `pdfDiff.view` | `diffEditor` | `diffEditor`: VS Code's diff editor. `unifiedPatch`: open the `git diff`-style patch directly. |
| `pdfDiff.pageMarkers` | `true` | Insert "Page N / M" separator lines. |
| `pdfDiff.collapseWhitespace` | `true` | Ignore spacing differences caused by layout. |
| `pdfDiff.removeBlankLines` | `false` | Remove blank lines. |
| `pdfDiff.hideHeadersFooters` | `false` | Hide running headers and footers (see below). |
| `pdfDiff.headerFooterMargin` | `10` | Height (% of the page) of the top and bottom zones where headers and footers are looked for. |
| `pdfDiff.patchContextLines` | `3` | Context lines around each change in the patch. |

### Hiding headers and footers

Running headers and footers (document title, date, "Page 3 of 12"…) are repeated on every page, so a single change to them shows up as noise on every page of the diff. With `pdfDiff.hideHeadersFooters` enabled, a line is removed when it sits in the top or bottom zone of its page (`pdfDiff.headerFooterMargin`, 10% by default) **and**:

- it is a page number (`3`, `- 3 -`, `Page 3`, `3 / 12`, `Page 3 of 12`, `Page 3 sur 12`…), or
- the same line appears in the top or bottom zone of at least one other page, ignoring digits (so `Draft – 01/12/2026` on one page and `Draft – 07/12/2026` on another count as the same line).

A line that appears only once in those zones, such as a footnote, is kept. Applies to both sides of the comparison.

Tip: to switch between side-by-side and inline, use the diff editor's `…` menu or the `diffEditor.renderSideBySide` setting.

## Limitations

- Only **text** is compared: changes to fonts, colors, images or layout that don't affect the text won't show up.
- Scanned PDFs (images without a text layer) have nothing to compare; run them through OCR first (e.g. `ocrmypdf`).
- Line order follows the PDF's internal content stream; on some complex layouts (columns, tables) it may differ from reading order.

## Bonus: `git diff` in the terminal

To make `git diff`, `git log -p` and `git show` display PDF text on the command line too (without the extension), using `pdftotext` (from *poppler-utils*):

```bash
# repository .gitattributes
echo '*.pdf diff=pdf' >> .gitattributes

# git config (global or per repository)
git config --global diff.pdf.textconv "sh -c 'pdftotext -layout \"\$0\" -'"
git config --global diff.pdf.cachetextconv true
```

## License

MIT. Bundles pdf.js (Apache-2.0, © Mozilla Foundation).
