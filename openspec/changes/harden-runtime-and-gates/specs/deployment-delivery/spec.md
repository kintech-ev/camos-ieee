# deployment-delivery delta

## ADDED Requirements

### Requirement: Release gates are executable and agree across local and remote runs

The repository MUST install an executable pre-commit hook. Security scanners, specification validation and whitespace validation MUST run with the same scope, pinned tool versions and strictness locally and in CI, and MUST fail closed when a required tool is missing or reports an unexpected version. The harness configuration MUST list every mandatory quality gate.

#### Scenario: Fresh clone installs the hook

- **WHEN** a maintainer runs `npm run hooks:install` in a fresh clone
- **THEN** the configured hook path resolves to an executable `.githooks/pre-commit`

#### Scenario: Scanner version differs

- **WHEN** the installed OpenGrep version differs from the pinned version
- **THEN** the scan fails before reporting a result

#### Scenario: Whitespace regresses in a worker or test file

- **WHEN** a change introduces trailing whitespace in `workers/` or `tests/`
- **THEN** the local CI gate and the remote workflow both fail

#### Scenario: Harness gate list

- **WHEN** a reviewer reads `harness.config.yaml`
- **THEN** it names every gate `npm run check` and local CI enforce and validates OpenSpec strictly

#### Scenario: CodeQL gate scope

- **WHEN** the CodeQL gate runs locally or in CI
- **THEN** it analyzes every tracked source file including dense client modules, ignores build output and the generated preview artifact, and fails on any finding without a reviewed disposition
