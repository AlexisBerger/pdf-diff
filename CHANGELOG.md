# Changelog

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
