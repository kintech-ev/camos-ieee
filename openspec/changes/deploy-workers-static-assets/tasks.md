# Tasks

## 1. Configuration

- [x] 1.1 Add `wrangler.jsonc` with assets-only Worker over `./dist` and `404-page` handling
- [x] 1.2 Derive `site` and `base` from `WORKERS_CI` and require `PUBLIC_SITE_URL` for Workers builds
- [x] 1.3 Document both targets in `docs/CONSTITUTION.md`

## 2. Verification

- [x] 2.1 `npm run check` still passes with the GitHub Pages base path
- [x] 2.2 Workers-mode build emits root-relative links, correct canonical and no `/design-system`
- [x] 2.3 Workers-mode build without `PUBLIC_SITE_URL` still builds at the root, omits canonical/OG and logs the documented warning
- [x] 2.4 `openspec validate deploy-workers-static-assets --strict` passes
