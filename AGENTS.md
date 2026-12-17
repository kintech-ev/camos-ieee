# CAMoS 2027 — Agent Guide

## Start here

Before changing the project, read the applicable project constitution, OpenSpec requirements, and the relevant source files. Use the repository's actual scripts, tool versions, and conventions; do not assume they exist.

## Sources of truth

- Conference facts: `src/content.ts`.
- Website styles and reusable UI: `src/styles.css` and `src/components/`.
- Visual reference: `src/pages/design-system.astro` (development only).
- Visual rules: `DESIGN.md`.
- Requirements and behavior: `openspec/specs/` and active changes in `openspec/changes/`.
- Canonical agent roles: `.agents/personas/`.

Keep project facts and role instructions in their source files. Do not duplicate them in pages or platform agent definitions.

## Personas and platform agents

`.agents/personas/` is the tracked source of truth for all agent roles. Every agentic tool used in this repository must expose these roles as its internal subagents. Create platform-native entry points in that platform's documented location—for example, GitHub Copilot uses `.github/agents/`—and point each entry point to the matching `.agents/personas/<name>.md` file.

Keep platform entry points as thin adapters. If a platform cannot load a referenced file, generate its required format from the canonical persona and keep it synchronized. Never maintain a second, independent version of role instructions. When the runtime supports delegation, the orchestrator selects relevant personas and gives each subagent its canonical instructions. Do not delegate recursively or claim delegation when the runtime cannot spawn agents.

| Persona | Canonical file | Responsibility |
|---|---|---|
| orchestrator | `.agents/personas/orchestrator.md` | Plan, coordinate, integrate, and assess completion |
| spec-architect | `.agents/personas/spec-architect.md` | Write verifiable OpenSpec changes |
| ui-ux-designer | `.agents/personas/ui-ux-designer.md` | Review UX, visual design, and accessibility |
| content-seo | `.agents/personas/content-seo.md` | Review public content and metadata |
| developer | `.agents/personas/developer.md` | Implement approved site changes |
| security-engineer | `.agents/personas/security-engineer.md` | Review security risks |
| qa-release | `.agents/personas/qa-release.md` | Verify requirements and release readiness |

## Required skills

Load the installed skill's `SKILL.md` and relevant references when the task matches. `.agents/skills/` is local and gitignored, so it is not shared by Git. Install required skills per developer/platform; report missing skills and never claim a skill was used when unavailable.

- **OpenSpec:** use for changes to requirements or behavior. Follow the installed version and this repository's schema; do not invent commands or artifacts. [Docs](https://openspec.dev/)
- **UI UX Pro Max:** use for UI, layout, or visual-design work. Its recommendations must fit the existing CAMoS system in `DESIGN.md`; it does not override project requirements. [Skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
- **Cloudflare Workers:** this site deploys as static assets on Workers using the existing Wrangler configuration. Use `wrangler`, `workers-development`, `workers-best-practices`, and `frameworks-on-cloudflare` skills for relevant deploy/runtime work. Do not add Agents SDK, Cloudflare One, or other Cloudflare services without an approved requirement.

## Project rules

- Preserve the static Astro architecture and existing route, asset, and content conventions.
- Do not add a UI framework, backend, SSR, runtime service, dependency, tracking, or personal-data collection without an approved requirement.
- Do not invent conference dates, fees, people, venue details, links, sponsors, IEEE status, or publication guarantees. IEEE Xplore publication is conditional.
- The official CAMoS 2027 conference website is https://camos.ieee.org/ (this repository). KINTECH is the organization that organizes and promotes the event; https://www.kintech-ev.de/ is the organizer's own external website, not the conference site. Do not present kintech-ev.de as the conference homepage or canonical event URL.
- Keep `/design-system` out of production. The `/kintech` route is only a fixed redirect to that external organizer destination (`https://www.kintech-ev.de/`); preserve the destination when the route is in scope.
- Avoid unrelated refactors. Preserve user changes. One agent owns each file; avoid parallel edits to shared files such as `src/styles.css` and `src/content.ts`.
- Do not commit, push, deploy, delete, or archive changes without explicit authorization.

## Local CI and commit security gate

Run `npm run ci:local` before treating a change as ready. It runs `openspec validate --all`, the project `npm run check` (content/security tests, OpenGrep, Astro check/build/site tests), secret scanning, `npm audit --audit-level=high`, local CodeQL `security-extended` for JavaScript/TypeScript, a Workers production build, and `wrangler deploy --dry-run`. It does not deploy or upload SARIF. Install the native Git hook with `npm run hooks:install`; it requires a fresh `.security/pre-commit-review.json` from the `security-engineer` subagent, bound to the staged diff SHA-256. The hook reruns local CI and blocks unresolved findings. Missing required tools or failed checks block the commit.

The security reviewer must inspect scanner results in source context. Do not call alerts confirmed without a reachable path and impact; document false-positive rationale. Do not suppress or baseline a finding without review. Full `security-audit` (six phases and full report artifacts) runs only when explicitly requested; the normal pre-commit review is focused on the staged change.

## Local CI and commit security gate

Run `npm run ci:local` from the repository root. It validates OpenSpec, runs `npm run check`, the secret scan and high-severity npm audit, runs local CodeQL `security-extended`, builds with the Workers production environment, and runs `wrangler deploy --dry-run`. It does not publish or upload SARIF. Required tools must be installed; missing tools or failed checks block the gate.

Install the native Git hook once per clone with `npm run hooks:install`. Before each commit, run the `security-engineer` persona against the staged diff and write `.security/pre-commit-review.json` containing its SHA-256, verdict, and findings. The hook rejects a missing or stale receipt, unresolved findings, critical/high findings, and any failing local CI step. False positives require evidence and rationale; accepted risks require owner approval. Full `security-audit` reporting is separate and only runs when explicitly requested.

Require the `CodeQL security gate (blocks findings)` check in GitHub branch protection for protected branches; a local hook alone can be bypassed.

## Change workflow

1. Read the relevant requirement, code, and existing diff.
2. For behavior or requirement changes, create/update and validate an OpenSpec change before implementation. Trivial fixes may use a reduced flow when the project rules allow it.
3. Implement only the approved scope.
4. Run applicable repository checks and inspect the final diff. A missing tool or skipped check is `NOT RUN`, never `PASS`.
5. Report changed files, checks actually run, results, blockers, and remaining work. Confirmed critical/high security findings block acceptance.

The application release check is `npm run check`; the full local gate is `npm run ci:local`. A failing required check means the task is not complete.
