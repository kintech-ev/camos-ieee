# Security Policy — CAMoS 2027

## Scope and identity

This repository builds the official CAMoS 2027 conference website, published at **https://camos.ieee.org/** (declared in `public/CNAME`). It is a static Astro site with a small set of Cloudflare Workers and build/security scripts.

- **CAMoS 2027** is the conference; https://camos.ieee.org/ is its official website and canonical event URL.
- **KINTECH** is the organization that organizes and promotes the event. https://www.kintech-ev.de/ is the organizer's own external website, **not** the conference site. The `/kintech` route on this site is only a fixed, `noindex` redirect to that external organizer destination; beyond validating that fixed redirect, the external organizer site is not part of this application's controlled attack surface.
- The development-only `/design-system` route must never be published to production.

Deployment surfaces are GitHub Pages (https://camos.ieee.org/), the Cloudflare Worker (`workers/`, with preview URLs in the `wrangler` configuration), and the preview/portal tooling. Conference facts live only in `src/content.ts` / `src/content-strings.ts`; do not invent dates, fees, people, links, sponsors, IEEE status, or publication guarantees. IEEE Xplore publication is conditional.

## Supported versions

Security fixes land on `main`, the branch published to https://camos.ieee.org/. Active feature and integration branches are scanned in CI but are not separate release channels. Preview, archived-change, and development-only routes are not supported production surfaces.

## Reporting a vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

- Preferred: use GitHub private reporting — **Security → Report a vulnerability** (Privately reported vulnerabilities / Security Advisories) on this repository.
- If private reporting is unavailable, contact the organizers through the official conference contact address published on https://camos.ieee.org/ (currently `camos@kintech-ev.de`, already listed in `src/content-strings.ts`).

Include a description of the issue, the affected file/route/worker, reproduction steps or proof of concept, realistic impact, and a suggested fix. Redact secrets and do not include live credentials or unnecessary personal data in reports. We will acknowledge the report, assess severity and reproducibility, and coordinate a fix and disclosure. Confirmed critical/high findings block release until resolved or explicitly accepted.

> Maintainer note: confirm that GitHub private vulnerability reporting is enabled and that the contact address above is monitored for security reports. This policy does not create a bug-bounty program; no paid bounty is promised unless one is explicitly announced.

## Security review and commit gate

This repository uses a local, evidence-backed pre-commit gate. Install the tracked Git hook once per clone:

```sh
npm run hooks:install   # git config --local core.hooksPath .githooks
```

The tracked hook is `.githooks/pre-commit` (bash). It requires a clean staged worktree (it blocks unstaged tracked changes so the reviewed diff matches the commit), validates a fresh `security-engineer` review receipt, and then runs the full local CI gate.

### Before commit

1. Stage the intended changes. The hook blocks if there are unstaged tracked changes; stage or stash them so the checks match the commit.
2. Run the `security-engineer` persona on the staged diff. It must inspect OpenGrep and CodeQL results in source context, distinguish confirmed findings from false positives, and write `.security/pre-commit-review.json` bound to the staged diff SHA-256.
3. Run `npm run ci:local`. The Git pre-commit hook runs this gate automatically and rejects missing or stale review evidence.

The generated receipt (`.security/pre-commit-review.json`) is ignored by Git; regenerate it after every staged-diff change. A valid receipt names the `security-engineer` reviewer, matches the current `git diff --cached --binary` SHA-256, has `verdict: pass`, resolves every finding (`fixed`, `false-positive-approved`, or `accepted-risk-approved`), and fixes all critical/high findings; accepted risks require explicit owner approval and rationale.

### Local checks (`npm run ci:local`)

Run `npm run ci:local` from the repository root before treating a change as ready. It validates OpenSpec (`npm run spec:validate` → `openspec validate --all --strict`), runs the existing application gate `npm run check` (content checks, security tests, OpenGrep, Astro check/build and site tests), scans tracked secrets, runs `npm audit --audit-level=high`, runs local CodeQL `security-extended` (`npm run codeql:local`), builds with the Workers production environment, and runs `wrangler deploy --dry-run`. It does not deploy or upload SARIF. CodeQL databases and SARIF remain in temporary local storage. OpenSpec CLI, CodeQL CLI, OpenGrep, Wrangler, npm and Python are required; missing tools fail closed.

### Findings and false positives

Fix confirmed vulnerabilities before commit. False positives require rule/location, source evidence, and data-flow rationale; do not hide findings with broad exclusions. Exact CodeQL false-positive fingerprints may be added to `.security/codeql-approved-false-positives.json` only after `security-engineer` review. Accepted risks require owner approval. Critical/high confirmed findings block commit and release.

The complete `security-audit` workflow (six phases and full report artifacts) is separate and runs only when explicitly requested. A normal commit review is focused on the staged change; it does not claim to be the full six-phase audit.

## GitHub enforcement and CI

Git hooks are local controls and can be bypassed with `git commit --no-verify`; the required server-side check is the CI gate. Require the **CodeQL security gate (blocks findings)** check in GitHub branch protection for protected branches.

- `.github/workflows/ci.yml` runs on pull requests and non-`main` pushes: it installs pinned OpenGrep and `@fission-ai/openspec@2.4.1`, runs `npm run spec:validate`, the mandatory `npm run check` gate, `npm run scan:secrets`, `npm audit --audit-level=high`, and the whitespace check.
- `.github/workflows/codeql.yml` runs CodeQL `security-extended` for JavaScript/TypeScript on pushes and pull requests to `main` and `develop`, on a weekly schedule, and via manual dispatch; the blocking `gate` job runs `npm run codeql:local` so unreviewed findings fail the check.

## Supply-chain and workflow controls

- GitHub Actions are pinned to full commit SHAs; OpenGrep is pinned by version and verified by SHA-256 in CI.
- CI runs with minimal `contents: read` permissions. The deploy workflow adds only the specific `pages: write` and `id-token: write` permissions it needs and checks out with `persist-credentials: false`.
- Secrets are never committed; the secret scanner blocks known token, key, and private-key patterns and reports file/line only, never the matched value. Cloudflare and Pages deploy credentials live in repository/environment secrets, not in the source tree.
- Scanner findings are triaged as confirmed, potential, or false positive with reproducible evidence; a scanner warning is not treated as a confirmed vulnerability without a reachable path and impact.

## External components

`node_modules/`, generated `dist/` and Worker bundles, and third-party services (GitHub Pages, Cloudflare, EasyChair, and the organizer website) are outside this repository's source. Third-party dependency risk is tracked through `npm audit` and upstream advisories. The external organizer site https://www.kintech-ev.de/ is operated by KINTECH and is not part of this application's code, deployment, or attack surface.
