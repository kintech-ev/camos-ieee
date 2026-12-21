# Spec Delta

## Purpose

Define safe, manifest-driven provisioning of the private Appwrite TablesDB
schema while keeping the local generator credential-free.

## ADDED Requirements

### Requirement: Dry-run planning by default

The provisioning command SHALL compare the generated manifest with the current
remote Appwrite state and print the planned operations without mutating remote
resources unless `--apply` is supplied.

#### Scenario: Plan only

- **WHEN** an operator runs `npm run appwrite:apply` without `--apply`
- **THEN** the command prints the planned changes or "No changes" and performs no create, update or delete requests

#### Scenario: Missing credentials or configuration

- **WHEN** required project configuration or `APPWRITE_API_KEY` is missing
- **THEN** the command fails closed without contacting or modifying Appwrite

### Requirement: Manifest-driven creation and alteration

With `--apply`, the provisioning command SHALL create a missing database,
tables, columns and indexes and SHALL update existing names, permissions, row
security, enabled flags, column requirements and varchar sizes to match the
manifest.

#### Scenario: Empty project

- **WHEN** the configured Appwrite project has no target database
- **THEN** the command creates the database and all 14 manifest tables with their columns and indexes

#### Scenario: Drift on existing resources

- **WHEN** remote metadata, a column requirement or size differs from the manifest
- **THEN** the command applies the corresponding update

#### Scenario: Repeated application

- **WHEN** the command is applied against a project that already matches the manifest
- **THEN** it reports no changes and performs no mutations

### Requirement: Non-destructive conflict handling

The provisioning command MUST NOT delete tables or columns, MUST abort before
any mutation when an existing column type or array setting is incompatible with
the manifest, and MUST leave extra remote columns or indexes unchanged.

#### Scenario: Incompatible column change

- **WHEN** the manifest requires a different type or array setting for an existing column
- **THEN** the command reports a conflict and makes no changes

#### Scenario: Extra remote resources

- **WHEN** the remote table contains a column or index absent from the manifest
- **THEN** the command reports a warning and leaves that resource unchanged

### Requirement: Asynchronous readiness and failure handling

The provisioning command SHALL wait for created or updated columns and indexes
to become available before dependent operations and SHALL fail when Appwrite
reports a failed or stuck resource.

#### Scenario: Column processing

- **WHEN** Appwrite returns a processing column status
- **THEN** the command waits until the column is available before creating indexes that reference it

#### Scenario: Failed resource

- **WHEN** a column or index reports `failed` or `stuck`
- **THEN** the command stops and reports the affected resource

### Requirement: Production and credential safety

The provisioning command MUST use the server API key only in request headers,
MUST NOT print credentials, and MUST require `--confirm-production` before
applying changes to a `production` project.

#### Scenario: Production apply without confirmation

- **WHEN** `APPWRITE_ENV=production` and `--apply` is passed without `--confirm-production`
- **THEN** the command fails without contacting or modifying Appwrite

#### Scenario: Credential leakage

- **WHEN** the command builds request URLs, request bodies or error output
- **THEN** the `APPWRITE_API_KEY` value is not included
