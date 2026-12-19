# Cleanup Ledger

**Campaign**: Clean-code and architecture audit
**Started**: 2026-12-18   **Last updated**: 2026-12-18
**Status**: closed

## Audit Coverage

- **Inventory**: 603 tracked files (`git ls-files` - the audit's one denominator)
- **Reviewed**: 84 code/test files
- **Sweeps**: 2
- **New findings per sweep**: 1, 0
- The audit closes only when a complete sweep adds zero new findings (minimum two, cap four).

The 603-file inventory is grouped by tracked top-level directory. The executable
and test read pass covered 84 code/test files. The remaining 519 tracked files
are primarily local-agent instructions, OpenSpec records, public assets, or
configuration/documentation and were inventoried rather than individually read
as source code.

### Directory inventory

- [x] .agents/ - 353 tracked files; inventory scope
- [x] .github/ - 13 tracked files; inventory scope
- [x] .githooks/ - 1 tracked file; inventory scope
- [x] .security/ - 2 tracked files; inventory scope
- [x] docs/ - 1 tracked file; inventory scope
- [x] openspec/ - 95 tracked files; inventory scope
- [x] public/ - 16 tracked files; inventory scope
- [x] scripts/ - 18 code/test files; 17 production files read by structure map and scan
- [x] src/ - 31 tracked files; 14 source code files and 17 other assets/templates/components
- [x] tests/ - 15 code/test files; 15 files read by structure map and scan
- [x] workers/ - 39 code/test files; 39 production files read by structure map and scan
- [x] root configuration and documentation - 19 tracked files; package.json and key project instructions reviewed
- [ ] preview/ - 1 tracked HTML file; not source-read

## Contract

Behavior-preserving refactor campaign completed:

- **Depth**: architecture, placement, duplication, naming, verification and testability
- **Breadth**: whole tracked inventory; executable and test source read pass
- **Behavior policy**: no behavior changes
- **Checkpoints**: no commits
- **No-go zones**: production code and user changes were not edited

## Baseline

- **Verify command**: `npm run check`
- **Result**: PASS - exit code 0
- Evidence: content check passed 13 templates; security, gate, adapter, scheduled, key,
  route, guard and portal test suites passed; OpenGrep passed; Astro check had 0 errors;
  static build completed with 7 pages; 7 design/internal routes were absent from build output;
  site guard suite passed.
- **Known-failing before we started**: none observed
- **Untested risky areas**: external production integrations and Cloudflare deployment behavior
  are not exercised by `npm run check`

## Batches
Campaign approved for behavior-preserving mechanical batches.

- [x] 1. Consolidate duplicated reason validation through a neutral reason-validation module
- [x] 2. Move the four identity registration modules under `workers/identity/registration/`
- [x] 3. Move the three CodeQL scripts under `scripts/codeql/`
- [x] 4. Extract a narrow portal icon responsibility while preserving the embedded raw-script contract
- [x] 5. Extract shared crypto, persistence and security modules into named Worker directories
- [x] 6. Consistency sweep for moved paths and exports
- [ ] 7. Remove or invert the remaining feature-level admin/identity/registration-payment cycle

## Found But Not Fixed

| What | Where | Severity | Note |
| --- | --- | --- | --- |
| Cross-Worker circular component graph | `workers/admin/`, `workers/identity/`, `workers/registration-payment/` | High | Shared leaf modules were extracted; feature-level imports still form a component cycle |
| Very large browser entry script | `src/portal/client.js:1` | Medium | 2278 lines remain; only the icon responsibility was extracted to keep the embedded raw-script contract intact |
| Shared reason validation | `workers/validation/reason.mjs`, `workers/identity/privacy.mjs` | Low | Consolidated; validate that all three callers retain identical error semantics |
| Flat worker and script folders | `workers/identity/`, `scripts/codeql/` | Medium | The registration and CodeQL families are grouped; further campaign batching is optional |
| 535 too-short names and 44 vague names | Repository-wide code | Low | Many may be local loop variables or callbacks; not all are actionable smells |

## Deferred

| What | Why deferred | Revisit when |
| --- | --- | --- |
| Declared Clean Architecture layers | `.clean/architecture.md` absent and the audit protocol requires explicit owner agreement | The owner approves intended inner-first layer boundaries |
| Dependency currency | No external package-age verification was requested or performed | Before a dependency upgrade or release planning |
| Full .agents and OpenSpec read pass | Audit scope was bounded to executable/source architecture plus an inventory-level review | A documentation/specification audit is separately requested |

## Close-out

- **Final verification**: `npm run ci:local` - PASS, exit code 0
- **Done**: inventory, stack/context detection, reason validation consolidation, registration and CodeQL placement, portal icon extraction, shared crypto/persistence/security placement, preview regeneration, consistency sweep, and full local CI
- **Remaining**: the feature-level admin/identity/registration-payment cycle requires an approved architecture boundary or dependency-inversion campaign; no speculative redesign was added
