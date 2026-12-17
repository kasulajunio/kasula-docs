# Contributing to Aegis Core

Thanks for your interest in contributing to **Aegis Core**!

## Guiding Principles
1. **Zero external runtime dependencies** — keep core built strictly on Node.js 22+ standard library (`node:sqlite`, `node:crypto`, `node:http`, `node:vm`, `node:test`).
2. **Security by default** — validate inputs, isolate every SQL query by `tenant_id`, avoid `innerHTML` / `eval` / `Function` in `public/js/`, and record security-sensitive actions in the SHA-256 audit ledger.
3. **Small, tested PRs** — every bug fix or feature should include tests in `tests/*.test.mjs`.

## Local Setup

Requires **Node.js `>= 22.5.0`** (no `npm install` needed):

```bash
# Run full test suite
npm test

# Run benchmarks
npm run bench

# Start local dev server with demo sandbox enabled
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start
```

## Before Opening a Pull Request
1. Run `npm test` and confirm all tests pass.
2. Check syntax across all `.js` / `.mjs` files (`node --check`).
3. Ensure `public/js/` introduces no unsafe DOM sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`).
4. Update docs (`README.md`, `SECURITY.md`, or `docs/ARCHITECTURE.md`) when behavior or APIs change.

## Great First Issues
* Add a lightweight zero-dependency 5-field cron expression parser for `src/core/scheduler.mjs`.
* Add keyboard navigation (`↑`/`↓`/`Enter`) to the `Ctrl+K` Command Palette in `public/js/app.js`.
* Add a visual diff view between two workflow versions in Workflows Studio.
* Add CSV/JSON export for `Runs` history.
