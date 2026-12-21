# Proposal

## Why

The local Appwrite schema generator describes the 14 private tables but only
prints JSON. Operators must create or alter the remote database, tables,
columns and indexes manually, which makes the checked manifest hard to apply
consistently and invites drift.

## What Changes

- Keep `scripts/appwrite-schema.mjs` credential-free and unchanged as the
  manifest source of truth.
- Add a separate provisioning command that compares the manifest with the
  current Appwrite state, prints a plan by default and mutates only when
  `--apply` is passed.
- Create or update the database, tables, columns and indexes through the
  Appwrite TablesDB REST API using a server administration key.
- Abort before mutating when an incompatible column type or array change is
  required; report extra remote columns and indexes without deleting them.
- Require `--confirm-production` before applying to a production project.

## Capabilities

### New Capabilities

- `appwrite-schema-provisioning`: Manifest-driven, non-destructive Appwrite
  schema reconciliation with dry-run planning, async readiness polling and
  production safeguards.

### Modified Capabilities

None. The credential-free schema generator contract remains in effect.

## Impact

`scripts/appwrite-schema-plan.mjs`, `scripts/appwrite-apply.mjs`,
`package.json`, `.env.example`, `README.md` and the new provisioning tests are
affected. Provider configuration, credentials, remote execution against a real
Appwrite project, destructive table/column deletion and automatic remote
qualification remain out of scope.
