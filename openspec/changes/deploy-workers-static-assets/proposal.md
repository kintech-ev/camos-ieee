## Why

The repository is connected to Workers Builds, but the build assumes GitHub Pages project-site hosting. A Worker serves the zone root, so a build with base `/camos-ieee` publishes links that 404. GitHub Pages stays live; the same commit must also publish correctly on Workers.

## What Changes

- Add `wrangler.jsonc` declaring an assets-only Worker over `./dist` with `404-page` handling.
- Derive `site` and `base` from the build environment: GitHub Pages keeps `/<repo>/`, Workers Builds uses the root and must provide `PUBLIC_SITE_URL`.
- Fail the Workers build when `PUBLIC_SITE_URL` is missing instead of publishing wrong canonical URLs.
- Keep the GitHub Pages workflow and its explicit environment unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deployment-delivery`: a second publication target for the same static artifact.

## Impact

Affected: `wrangler.jsonc`, `astro.config.mjs`, `docs/CONSTITUTION.md`, OpenSpec deployment spec. No change to the Pages workflow, site routes, content, or runtime configuration; the Worker has no script, bindings, or secrets.
