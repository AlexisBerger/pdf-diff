# Changelog

## 1.1.0

- New `pdfDiff.hideHeadersFooters` setting: hides running headers, footers and page numbers, so they don't clutter the diff. Footnotes and other one-off lines are kept. Zone size set by `pdfDiff.headerFooterMargin`.
- New title bar button in PDF comparisons to toggle headers and footers.
- Fix: two pieces of text on the same line, placed right to left in the PDF, were glued together without a space.

## 1.0.1

- Fix on Windows: text extraction failed with `Invalid factory url: "…\cmaps\" must include trailing slash`.
- CI now also runs the tests on Windows and macOS.
- Version tags with or without a leading `v` trigger a release; an existing release gets the `.vsix` attached.

## 1.0.0

- Compare two PDFs (Explorer, Command Palette, select-for-compare).
- Compare with HEAD, with any revision, or between two revisions (follows renames).
- Button in the Source Control panel for modified PDFs.
- Unified patch view, `git diff` style.
- Password-protected PDFs, pages without text, automatic refresh.
- English and French UI.
- CI pipeline: tests, `.vsix` build, GitHub Release on tags.
