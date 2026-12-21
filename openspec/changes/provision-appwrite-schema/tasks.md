# Tasks

## 1. Planning and execution

- [x] 1.1 Add a pure schema planner that diffs the generated manifest against remote state and reports conflicts and warnings.
- [x] 1.2 Add an Appwrite TablesDB REST client and executor with dry-run default, `--apply`, async column/index readiness polling and non-destructive conflict handling.
- [x] 1.3 Preserve the credential-free generator contract and add the `--confirm-production` guard for production targets.

## 2. Tests and documentation

- [x] 2.1 Add fixture tests for empty-project planning, drift updates, index replacement, conflict handling, REST payloads, readiness polling and CLI safety.
- [x] 2.2 Wire `appwrite:apply` and `test:appwrite` into `package.json`, and document the workflow in `README.md` and `.env.example`.

## 3. Verification

- [x] 3.1 Run `npm run test:appwrite`, `npm run spec:validate` and `npm run check` and record exit codes; note that remote Appwrite qualification requires owner-supplied credentials and approval. Local checks passed (exit 0); remote qualification was not run.
