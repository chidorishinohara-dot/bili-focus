# Bili Focus Project Rules

## Scope

- `extension/` contains the Chrome Manifest V3 extension.
- `native-host/` contains the Windows native messaging helper.
- `tests/` contains dependency-free automated tests.
- Generated binaries and native host manifests belong in `native-host/build/`.

## Engineering Rules

- Keep the project dependency-free unless a dependency is explicitly approved.
- Use English for code, identifiers, comments, and commit messages.
- Keep user-facing interface text in Simplified Chinese.
- Do not store credentials, cookies, or Bilibili account data.
- Do not block Task Manager, secure desktop shortcuts, or system recovery paths.
- Any Bilibili selector change must retain a visible fallback exit.

## Verification

- Start every PowerShell verification command from the repository root resolved with `git rev-parse --show-toplevel`.
- Do not rely on the command tool's working-directory parameter.
- Run `node --test tests/*.test.js`.
- Run `powershell -ExecutionPolicy Bypass -File native-host/build.ps1`.
- Parse every JavaScript file with `node --check`.
- Parse JSON containing non-ASCII text with Node and explicit UTF-8; do not use Windows PowerShell 5.1 default text decoding.

## Release Discipline

- Update `BACKLOG.md` after each work session.
- Do not commit generated files from `native-host/build/`.
- Do not publish, install registry entries, or load the extension without user action.
