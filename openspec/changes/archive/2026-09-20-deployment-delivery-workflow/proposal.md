# Change: Deliver the CAMoS 2027 site through GitHub Pages

## Why

The existing static site needed production delivery: validation before merge, publication of `main` only, a reachable project-site URL until the conference domain exists, and a documented domain attachment path.

## What Changes

- Adds `.github/workflows/ci.yml` (validation) and `.github/workflows/pages.yml` (publication).
- Adds the repository-derived base path through `PUBLIC_SITE_URL` / `PUBLIC_BASE_PATH` and `src/paths.ts`.
- Adds `docs/DEPLOYMENT.md` with manual checkpoints, rollback, retry and custom-domain procedure.
- Migrated from the Spec Kit workflow to OpenSpec; the original specification and quality checklist are kept in this change as `original-spec.md` and `original-checklist.md`.

## Out of Scope

- Application changes: conference content, routes, design tokens and visual identity.
- Purchasing, registering or verifying the official conference domain.
