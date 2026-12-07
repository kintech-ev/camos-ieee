# Change: Fix release-validation findings

## Why

The `validate-release` verification pass found defects that violate the published specs: a manual Pages run can publish any branch, promotion to `main` skips secret detection and whitespace validation, the content guard cannot see facts hardcoded in templates, conference facts are duplicated across pages and components, the Connectivity accent uses the institutional blue instead of its documented token, the venue page's only `h1` is a place name, the build never asserts that `/design-system` was removed, and documentation links point to files deleted in the Spec Kit migration.

## What Changes

- `pages.yml`: restrict both jobs to `refs/heads/main`, run the shared secret scan and whitespace validation before the artifact, and verify the published routes and the absent `/design-system` after deploy. Pin every action to a commit SHA.
- `ci.yml`: use the shared secret-scan script instead of an inline regex that echoed matched material.
- Add `scripts/check-secrets.mjs` and a `scan:secrets` script; extend `scripts/check-content.mjs` to reject literal conference facts in `src/pages` and `src/components`.
- `src/content-strings.ts`: derive city, country, location, short format and organizer URL so templates stop hardcoding facts; update every consumer.
- `src/styles.css`: Connectivity accent resolves to `--blue-600`; notice prose respects the reading width.
- `src/pages/venue-registration.astro`: page `h1` names the page, not the host city.
- `src/pages/design-system.astro`: responsive table wording matches the implemented behaviour.
- `astro.config.mjs`: fail the build if an internal route survives removal.
- `README.md`: point harness, design-system and deployment references at `docs/CONSTITUTION.md`.

## Out of Scope

- New routes, content, visual vocabulary, dependencies or deployment targets.
- Conference facts, dates, fees or IEEE claims: they keep their current confirmed/pending state.
- Domain attachment, branch protection and other account-level checkpoints.
