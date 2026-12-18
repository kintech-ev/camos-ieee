# Tasks

## 1. Gate integrity

- [x] 1.1 Make `.githooks/pre-commit` executable and point `hooks:install` at `scripts/install-hooks.mjs`
- [x] 1.2 Remove the unreferenced fail-open `scripts/pre-commit.mjs` after moving the whitespace gate into local CI
- [x] 1.3 Add the whitespace gate for `workers/` and `tests/` locally and in CI, Pages and deploy
- [x] 1.4 Assert the pinned OpenGrep version in the scan script and reconcile the harness gate list and strict OpenSpec validation
- [x] 1.5 Repair the CodeQL suite reference, analyze the tracked source tree including dense modules, and record reviewed dispositions for remaining findings

## 2. Runtime controls

- [x] 2.1 Declare `EVENT_ID` for the identity Worker and refuse unknown cron entries in both scheduled entry points
- [x] 2.2 Forward the validated participant address across the payment service binding
- [x] 2.3 Size the shared-address rate limits for a shared office or campus NAT while keeping per-principal limits binding
- [x] 2.4 Require an explicit contact permission for participant contact email and remove the dead `apiError` export and unreachable lifecycle branch

## 3. Verification

- [x] 3.1 Add adapter-contract, scheduled-entry-point, deterministic-key and gate-configuration tests
- [x] 3.2 Add deny-by-default and authorized route tests for the uncovered HTTP routes
- [x] 3.3 Run `npm run check`
