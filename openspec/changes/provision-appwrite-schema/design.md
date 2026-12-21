# Design

## Context

`generateSchema` already encodes the 14-table private schema, indexes and row
security for a sandbox or production project. The manifest is credential-free
and covered by tests. Applying it remotely requires a separate boundary so the
generator never reads an API key or connects to Appwrite.

## Goals / Non-Goals

**Goals:** Apply the existing manifest idempotently to an Appwrite TablesDB
database, show planned changes before any mutation, preserve private ACLs and
row security, and fail closed on incompatible drift.

**Non-Goals:** Provision Appwrite projects, API keys or provider credentials;
delete tables or columns; rename keys; migrate column types; run remote
qualification or enable production features.

## Decisions

- **Separate planner and executor**: a pure planner compares the manifest with
  a remote snapshot and emits ordered operations, warnings and conflicts.
  `executePlan` performs only those operations through a small TablesDB REST
  client, using `workers/security/security.mjs` outbound request handling.
- **Dry run by default**: the CLI reads remote state and prints the plan; only
  `--apply` mutates. Conflicts abort the whole plan before the first mutation.
- **Non-destructive**: missing resources are created; names, permissions, row
  security, enabled flags, column `required`/varchar `size` and mismatched
  indexes are updated. Mismatched indexes are deleted and recreated because the
  TablesDB API has no index update route. Extra remote columns and indexes are
  reported and left unchanged. Type or array changes require a manual
  migration.
- **Async readiness**: Appwrite processes columns and indexes asynchronously.
  The executor waits for touched columns to become `available` before creating
  indexes and waits for indexes to become available, failing on `failed` or
  `stuck` resources.
- **Production guard**: environment validation still comes from
  `generateSchema`, and applying with `APPWRITE_ENV=production` additionally
  requires `--confirm-production`.
- **REST contract**: paths and payloads follow the installed Appwrite SDK's
  TablesDB endpoints (`POST/PUT /tablesdb`, `POST/PUT .../tables`,
  `POST/PATCH .../columns/{type}`, `POST/DELETE .../indexes`). Tests use an
  in-process fake of that contract; real project qualification remains external.

## Risks / Trade-offs

- [Risk] Appwrite versions may differ in column statuses or update payload
  requirements. Mitigation: fixture tests cover the contract, and the executor
  surfaces API errors without printing credentials; real qualification is an
  external prerequisite.
- [Risk] Replacing a mismatched unique index briefly removes the constraint.
  Mitigation: only requested when the manifest and remote index differ, after
  columns are available, and the replacement is created immediately.
- [Risk] Partial application if a remote call fails midway. Mitigation: plan
  conflicts abort first, changes are additive or idempotent, and rerunning the
  plan reports remaining drift.
