# CAMoS 2027 — Agent Guide

## 1. Operating contract

Deliver the requested outcome, not merely a plan. Preserve approved behavior, security invariants, existing user changes and the institutional design. All project Markdown, specifications, reports, documentation and persona definitions must be written in English.

Before editing, inspect the working tree, applicable instructions, requirements, implementation and tests. Establish a stable baseline for non-trivial work. If concurrent edits affect the same scope, coordinate ownership before proceeding; never overwrite, commit or stash user changes to obtain a clean baseline.

Explicit owner decisions and approved project requirements govern scope. Project instructions take precedence over generic skill recommendations. Resolve conflicting requirements before changing behavior; do not silently choose a new policy.

## 2. Sources of truth

| Concern | Source |
|---|---|
| Project constitution | `docs/CONSTITUTION.md`, if available |
| Requirements and behavior | `openspec/config.yaml`, `openspec/specs/`, active `openspec/changes/` |
| Conference facts | `src/content.ts` |
| Visual rules | `DESIGN.md` |
| Website styles and components | `src/styles.css`, `src/components/` |
| Visual reference (development only) | `src/pages/design-system.astro` |
| Security policy | `SECURITY.md`, if available |
| Canonical agent roles | `.agents/personas/` |
| Local skills | `.agents/skills/` |
| Executable checks and deployment | `package.json`, scripts, workflows and actual Wrangler configuration |

Read relevant `.clean/` context and recorded decisions as described in the managed Clean Code section below. Inspect any owner-supplied remediation plan when it is part of the task. Do not duplicate canonical facts, role definitions or requirements in secondary files. Verify paths and commands against the current checkout.

## 3. Personas and delegation

`.agents/personas/` is the tracked source of truth for agent roles. Every supported agent runtime must expose these roles through its documented native subagent mechanism. Keep platform adapters thin (for example, `.github/agents/`); reference canonical definitions or generate synchronized adapters when references are unsupported.

| Persona | Canonical file | Responsibility |
|---|---|---|
| orchestrator | `.agents/personas/orchestrator.md` | Coordinate scope, delegation, integration and acceptance |
| spec-architect | `.agents/personas/spec-architect.md` | OpenSpec requirements, scenarios and traceability |
| ui-ux-designer | `.agents/personas/ui-ux-designer.md` | Design, responsive behavior and accessibility |
| content-seo | `.agents/personas/content-seo.md` | Academic content and metadata |
| developer | `.agents/personas/developer.md` | Approved implementation and refactoring |
| security-engineer | `.agents/personas/security-engineer.md` | Security review and evidence-based findings |
| qa-release | `.agents/personas/qa-release.md` | Independent verification and release readiness |

For non-trivial work, the orchestrator selects relevant personas, supplies their canonical instructions, assigns one writer per file and coordinates independent security and QA reviews. Delegate independent read-only tasks in parallel when supported. Do not delegate recursively or claim subagents were invoked when the runtime cannot spawn them; disclose that limitation and perform the applicable checks directly. Reviewers should not approve their own implementation as an independent review.

## 4. Skill discovery and mandatory usage

Skills are executable workflow guidance, not optional reading suggestions. Before non-trivial work, discover applicable skills in `.agents/skills/` and the runtime's documented project and user skill locations. Inspect skill metadata, load each relevant `SKILL.md`, and follow its required references, scripts and stack-specific packs. Repeat discovery when the task scope changes. The list below is a minimum, not an exhaustive allowlist.

| Skill | When to use |
|---|---|
| OpenSpec | Requirements, behavior changes, implementation against specs, coverage and acceptance |
| Clean Code (`clean-code`) | All non-trivial code work; apply its quality rules to every code change |
| Safe Refactor (`safe-refactor`) | Structural refactoring, extraction, deduplication and ownership changes |
| UI UX Pro Max | UI, layout, design system, responsiveness and accessibility |
| OpenGrep | Relevant source security review and required scanning gates |
| Security Audit (`security-audit`) | Full six-phase audit when explicitly requested; use relevant security guidance for focused reviews |
| Cloudflare skills | Relevant runtime, Workers, bindings, deployment and Wrangler work; including `wrangler`, `workers-development`, `workers-best-practices`, `frameworks-on-cloudflare` |
| Any other applicable installed skill | Use whenever its documented scope matches the task |

Prefer project-local skills in `.agents/skills/` for general discovery, while respecting skill-specific resolution rules (including the managed Clean Code block below). Follow the installed version rather than inventing commands. Do not load unrelated skills merely to satisfy a checklist. `.agents/skills/` is local and gitignored; missing skills must be reported, and mandatory skill-dependent gates cannot be claimed as passed. Use available project guidance for unblocked work. Do not install or execute untrusted remote scripts automatically.

OpenSpec reference: https://openspec.dev/. UI UX Pro Max reference: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill.

## 5. OpenSpec workflow

OpenSpec is the requirements authority, not an optional documentation step. Read the relevant main specs and active changes before implementation. For requirement or behavior changes, create or update the appropriate OpenSpec change and validate it before implementation. Follow the installed schema for proposals, designs, delta specs and tasks. Pure behavior-preserving refactors and trivial fixes may use a reduced workflow where project rules permit; record the rationale and trace existing requirements.

Map each affected requirement and scenario to implementation and test evidence. Resolve drift and conflicts explicitly. Mark tasks complete only after their acceptance criteria are verified. Keep external dependencies and approval-gated work open. Validate with the repository's actual strict validation command (prefer `npm run spec:validate` when defined; otherwise verify the installed OpenSpec CLI supports `openspec validate --all --strict`). Do not archive or sync changes destructively without authorization.

## 6. Engineering and refactoring workflow

The installer-managed Clean Code rules in section 10 are mandatory and apply throughout this workflow; they are not a separate optional phase. Use Clean Code and Safe Refactor together for structural changes.

1. **Frame:** establish scope, requirements, ownership, assumptions, invariants and measurable acceptance criteria.
2. **Inspect and prove:** read nearby code, contracts and tests; capture baseline checks and add characterization tests before risky changes. For UI work capture representative desktop/mobile states.
3. **Plan and delegate:** identify the smallest cohesive changes, dependencies and applicable OpenSpec work; assign owners and reviewers.
4. **Implement:** make targeted changes in the owning units. Separate behavior changes from behavior-preserving refactors. Preserve intentional differences in provider contracts; deduplicate only when semantics agree. Avoid speculative architecture, unnecessary dependencies and unrelated cleanup.
5. **Verify:** run focused tests after each coherent change, then broader checks according to risk. Cover real adapter contracts, authorization, failure paths and relevant browser behavior; mocks alone do not establish production integration readiness.
6. **Review and reconcile:** inspect the diff, resolve confirmed findings, update affected documentation and OpenSpec evidence, and rerun affected gates.
7. **Complete:** continue unblocked work until the requested acceptance criteria are met. Report actual blockers rather than presenting partial implementation as finished.

For registration, identity, payments and administration, preserve authorization and ownership checks, session semantics, error contracts, deterministic keys, idempotency, webhook verification, transactional consistency, audit ordering, feature flags and lease behavior unless an approved requirement explicitly changes them. Never weaken tests or security controls to make a refactor pass.

## 7. Project invariants

- Preserve the static Astro public-site architecture, existing authorized Workers and service integrations, route conventions and asset contracts. Do not introduce SSR, a UI framework, new backend services, tracking, dependencies or personal-data collection without an approved requirement.
- Preserve the institutional design system; use existing tokens and components. Verify responsive layout, keyboard access, focus, contrast and relevant visual regressions. Do not invent conference facts, fees, people, venue details, links, sponsors, IEEE status or publication guarantees. IEEE Xplore publication is conditional.
- The official conference website is https://camos.ieee.org/. KINTECH organizes and promotes the event; https://www.kintech-ev.de/ is its separate external website, not the conference canonical URL.
- `/kintech` is a fixed redirect to `https://www.kintech-ev.de/`. Keep `/design-system` and other designated development-only routes out of production; verify actual build artifacts and deployment routing.
- Preserve GitHub Pages and Cloudflare Workers deployment contracts. Do not add Agents SDK, Cloudflare One or other services without an approved requirement.
- Preserve the existing `docs/` ignore rules exactly; do not remove or rewrite them, force-add ignored documents, or silently broaden scanner scope. Keep local skills and secrets out of version control according to existing rules.
- Do not commit, stash, push, deploy, delete user files or archive changes without explicit authorization.

## 8. Security, local CI and commit gate

Use `npm run check` as the application release check and `npm run ci:local` as the full local gate. Verify the actual scripts before running them; reconcile missing or inconsistent gates within approved scope rather than inventing successful results.

The full gate must cover strict OpenSpec validation, content and security tests (`npm run test:security`), gate-configuration tests (`npm run test:gates`), OpenGrep, Astro checks and build, site tests, secret scanning, whitespace checks for `workers/` and `tests/` as well as the site sources, `npm audit --audit-level=high`, local JavaScript/TypeScript CodeQL `security-extended` (`npm run codeql:local`, analyzing the source tree git would commit with dense modules included and generated output excluded), Workers production build and `wrangler deploy --dry-run`. It must not publish or upload SARIF. Run additional required tests for affected functionality. Missing mandatory tools or failed checks block acceptance; the OpenGrep gate requires exactly the pinned version in `scripts/gate-config.mjs`. `npm run ci:workflow` reproduces the `ci.yml` steps in a clean tracked-only checkout with a fresh `npm ci` and the pinned OpenSpec CLI; use it to diagnose or verify GitHub Actions failures locally. The CodeQL workflow's gate job reads the SARIF artifact the analyze job writes to `codeql-results` (`scripts/codeql/codeql-sarif-gate.mjs`) instead of requiring the CodeQL CLI on `PATH`, fails closed when analysis does not succeed, and evaluates pull requests against the policy and baseline on the base commit.

Install the native Git hook once per clone using `npm run hooks:install` (which sets `core.hooksPath` and makes `.githooks/pre-commit` executable); verify that the configured hook is executable and actually runs. Before an authorized commit, the `security-engineer` must review the staged diff and produce a fresh `.security/pre-commit-review.json` using the repository's actual receipt schema, bound to the staged diff SHA-256. The hook must reject missing or stale receipts, unresolved findings and failing local CI steps. A receipt is not a substitute for review evidence.

Inspect scanner findings in source context, including reachability, prerequisites and realistic impact. Document false positives with evidence; accepted risks require owner approval. Never suppress or baseline findings merely to obtain a green gate. Confirmed unresolved critical/high findings block acceptance. Full six-phase `security-audit` reporting is separate from the focused pre-commit review and runs when explicitly requested.

Require the `CodeQL security gate (blocks findings)` check in GitHub branch protection for protected branches. Local hooks can be bypassed; remote CI remains independent. Do not claim branch protection or account settings were verified without evidence or change them without authorization.

## 9. Definition of done and reporting

A change is complete only when approved scope is implemented, applicable OpenSpec scenarios are evidenced, relevant regressions are resolved, mandatory checks pass and required reviews are complete. For each check report the command, result (`PASS`, `FAIL`, or `NOT RUN`), exit code when available and evidence. Distinguish unit tests, mocked integration, sandbox qualification and production verification.

Report changed files, requirement coverage, skills actually used, subagents actually invoked, security findings, decisions, limitations and remaining external blockers. Never claim a missing tool, skipped test, unverified integration, stub or placeholder is complete. Keep unrelated work unblocked where possible, but do not declare release readiness with unresolved mandatory gates.

## 10. Installer-managed Clean Code policy

The following block is maintained by the Clean Code skill installer. It is part of this guide's engineering policy and is referenced by sections 4 and 6. Keep its markers and contents intact; update it through the authorized installer workflow, not manual edits. This avoids maintaining two independent copies of the skill rules.

<!-- clean-code-skills:begin v4.0.0 -->

## Clean Code Rules (clean-code-skills)

Non-negotiable for all code work.

**Read the skill before non-trivial work.** First existing path wins: `.claude/skills/clean-code/SKILL.md`, `.agents/skills/clean-code/SKILL.md`, `.github/skills/clean-code/SKILL.md`, `skills/clean-code/SKILL.md`. Then your stack's packs, named by the skill's `scripts/detect_stack.py` or `references/framework-map.md`.

**Load project context first.** If present: `.clean/context.json`, `.clean/architecture.md`, `.clean/decisions.md`, `.clean/ledger.md`, `.clean/structure.md` rows for your area; then project instruction files. Recorded decisions are settled. Project instructions outrank this block.

### Work Loop

1. Frame: behavior change, design-relevant assumptions, smallest scope, success check.
2. Read first: nearby code, naming, tests, error style, framework idioms; search for existing implementations.
3. Place: owning unit; which side of which boundary.
4. Edit surgically: smallest diff, targeted edits (no whole-file regeneration), nothing unrelated; remove what your change orphaned.
5. Verify: narrowest meaningful check, broader as risk demands.
6. Review the diff against these rules, missing tests included.

### Layers

- Undeclared layers (`.clean/architecture.md`): follow framework pack's idiomatic structure.
- Declared: Dependency Rule strict; source dependencies point inward, to higher-level policy; nothing inner names anything outer (class, function, variable, annotation, data format).
- Business rules highest; database, web, UI, framework are details behind policy-owned interfaces.
- SQL stays in data access; rows, ORM types, framework request/response objects never travel inward. Never derive business objects from framework base classes or annotate them; dependency-injection wiring in `main`.
- Component graph acyclic; no speculative boundary, layer, or service.

### File And Code Placement

- Role decides folder, per pack roles and project layout; mirror similar files. Resolve paths from project root, never defaulting to repository root or current directory.
- New file only without a cohesive home; wire fully (imports, exports, registration, build config). Unreferenced files are dead code.
- Never create sibling variants (`_v2`, `_new`, `_final`, `_enhanced`, `_copy`) or grow junk drawers (`utils`, `helpers`, `common`); name the domain concept.
- Narrowest access modifier; no scratch files or debug output in project tree.

### One Job Per Unit

- Single responsibility at every scale. Needs "and" to describe? Split.
- Parsing, domain rules, persistence, external calls, presentation, construction: separate homes. Orchestrators sequence collaborators, hold no business rules.
- Different actors' code stays apart, even if identical today. New behavior goes to its owning unit, not the open file.

### Quality Bars

- Names reveal intent, use project vocabulary, disclose side effects.
- Functions: one thing, one abstraction level. Comments: why, never what or how; short.
- Never swallow errors; keep causes and context; model expected alternate outcomes as values; no secrets in logs.
- Tests deterministic, behavior-focused. Never weaken, skip, or delete failing tests; never verify business rules through UI.
- Verify every API, function, option, config key against this codebase and installed versions; never trust memory.
- Deduplicate only copies that must change together.
- Match local style; formatters and linters own formatting.

### Scope And Honesty

- Surgical by default: report unrelated smells, never fix them unless the requested outcome needs it: smallest fix, reported separately. Whole-project cleanup only on explicit request (`references/project-refactor.md`).
- Report honestly: commands run, results, what was not run, remaining risk. Never claim unverified success or present a stub or placeholder as finished.
- Record lasting decisions in `.clean/decisions.md`, if present.

### Keeping These Rules Current

This block is installer-owned: never hand-edit. To update, re-run the installer from project root, or ask the user. Never fetch and execute a remote script on your own initiative.
<!-- clean-code-skills:end -->
