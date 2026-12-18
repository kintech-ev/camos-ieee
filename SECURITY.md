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
npm run hooks:install   # sets core.hooksPath to .githooks and chmods .githooks/pre-commit to 0755
```

The tracked hook is `.githooks/pre-commit` (bash). It requires a clean staged worktree (it blocks unstaged tracked changes so the reviewed diff matches the commit), validates a fresh `security-engineer` review receipt, and then runs the full local CI gate. `tests/gate-config.test.mjs` asserts that the tracked hook is executable and that the installer blocks a commit without a receipt.

### Before commit

1. Stage the intended changes. The hook blocks if there are unstaged tracked changes; stage or stash them so the checks match the commit.
2. Run the `security-engineer` persona on the staged diff. It must inspect OpenGrep and CodeQL results in source context, distinguish confirmed findings from false positives, and write `.security/pre-commit-review.json` bound to the staged diff SHA-256.
3. Run `npm run ci:local`. The Git pre-commit hook runs this gate automatically and rejects missing or stale review evidence.

The generated receipt (`.security/pre-commit-review.json`) is ignored by Git; regenerate it after every staged-diff change. A valid receipt names the `security-engineer` reviewer, matches the current `git diff --cached --binary` SHA-256, has `verdict: pass`, resolves every finding (`fixed`, `false-positive-approved`, or `accepted-risk-approved`), and fixes all critical/high findings; accepted risks require explicit owner approval and rationale.

### Local checks (`npm run ci:local`)

Run `npm run ci:local` from the repository root before treating a change as ready. It validates OpenSpec (`npm run spec:validate` → `openspec validate --all --strict`), runs the existing application gate `npm run check` (content guard, security suites, gate-configuration tests, OpenGrep, Astro check/build and site tests), scans tracked secrets, checks whitespace in uncommitted sources and in the HEAD commit (`src`, `scripts`, `public`, `astro.config.mjs`, `package.json`, `.github`, `workers`, `tests`), runs `npm audit --audit-level=high`, runs local CodeQL `security-extended` (`npm run codeql:local`), builds with the Workers production environment, and runs `wrangler deploy --dry-run`. It does not deploy or upload SARIF. CodeQL databases and SARIF remain in temporary local storage. OpenSpec CLI, CodeQL CLI, OpenGrep, Wrangler, npm and Python are required; missing tools fail closed, and `scripts/scan-opengrep.mjs` fails when the installed OpenGrep version differs from the pinned `2.1.0`.

`npm run codeql:local` analyzes the repository's tracked source tree (so a local run and the clean CI checkout analyze the same files), includes dense-but-readable modules such as `src/portal/client.js`, `src/admin/admin.js` and `src/identity/*.js`, and excludes generated output and `preview/index.html` because its sources are analyzed. It fails on any finding without an approved, fingerprinted disposition.

### Findings and false positives

Fix confirmed vulnerabilities before commit. False positives require rule/location, source evidence, and data-flow rationale; do not hide findings with broad exclusions. Exact CodeQL false-positive fingerprints may be added to `.security/codeql-approved-false-positives.json` only after `security-engineer` review. Accepted risks require owner approval. Critical/high confirmed findings block commit and release.

The complete `security-audit` workflow (six phases and full report artifacts) is separate and runs only when explicitly requested. A normal commit review is focused on the staged change; it does not claim to be the full six-phase audit.

### Runtime controls

- **Rate limits.** Each Worker keeps its per-principal bucket as the binding abuse control. The shared-address ceiling exists so a single office or campus NAT is not locked out: `workers/admin/index.mjs` admits 600 requests per 10 minutes per address with a 100-per-10-minute per-staff bucket, and `workers/identity/index.mjs` admits 2400 requests per 10 minutes per address with 60-per-10-minute registration, 30-per-10-minute profile, 5-per-hour evidence, 5-per-10-minute affiliation, 8-per-10-minute e-mail, 30-per-10-minute OTP-verification, 12-per-10-minute OAuth and 15-per-10-minute certificate-verification buckets. The payment Worker keys its pre-authentication edge bucket on the platform `cf-connecting-ip`; over the first-party service binding the identity Worker forwards the validated participant address as `X-Camos-Client-IP`, which the payment Worker accepts only when the platform header is absent and only after validation.
- **Administrative data minimization.** Participant contact email is part of the `papers` projection (author correspondence) and of the registration projection only for an actor holding `registrations.contact`, which is granted to the registration manager and privacy manager and not to attendance, settings, role or audit roles.
- **Scheduled work fails loudly.** Both scheduled entry points refuse an unregistered task name, and the identity Worker refuses to run when its deployed `EVENT_ID` is absent (`wrangler.identity.jsonc` declares `camos-2027`). `tests/scheduled-tasks.test.mjs` asserts that the deployed cron lists and the handler task maps agree.
- **Generated preview freshness.** `preview/index.html` embeds `src/portal/client.js` and `src/styles.css` under a hash-pinned CSP. `npm run portal:preview` regenerates it and `npm run check` (`tests/gate-config.test.mjs`) fails when the embedded script, stylesheet or CSP hash is stale.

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
