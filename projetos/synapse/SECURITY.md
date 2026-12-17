# Security Policy — Synapse

## Reporting a Vulnerability

Please do not open a public issue with exploit details. Report security issues privately via GitHub Security Advisories or contact `@kasulajunio` directly.

## Security Architecture

- **Zero runtime npm dependencies:** eliminates third-party transitive supply-chain bloat.
- **Encrypted external LLM vault:** provider API keys are encrypted at rest with `AES-256-GCM` + `scrypt` key derivation and `AAD` (`provider:<id>`).
- **Prompt-injection & DLP firewall:** scans inputs for override attempts, system-prompt exfiltration, role hijacking, delimiter spoofing, Unicode bidi control characters, AWS/GitHub/PEM/JWT secrets, CPF/emails, and high Shannon-entropy tokens.
- **Sandboxed SQL & Virtual FS:** `sql.query` enforces read-only single-statement `SELECT`/`WITH` and restricts access exclusively to `ds_*` analytical tables (internal tables like `providers`, `memories`, and `traces` are blocked). `fs.sandbox` stores files strictly inside SQLite and rejects `..` traversal and absolute paths.
- **Safe math parser:** `calc.evaluate` uses a recursive-descent parser — no `eval`, `Function`, or `vm`.
- **Fail-closed production auth:** when `SYNAPSE_LOCAL_MODE=false` (or `SYNAPSE_API_KEY` is set), all `/api/v1/*` and `/mcp` routes require `Authorization: Bearer <token>` compared with `crypto.timingSafeEqual`.
- **No unsafe DOM sinks:** the Web Console is rendered via safe DOM helpers (`textContent` / `createElement` / `createElementNS`), with strict `Content-Security-Policy` (`script-src 'self'; object-src 'none'`).
