# Tasks

## Validation

- [x] 1.1 Separate pre-merge validation from production publication
- [x] 1.2 Run `npm run check` as the mandatory gate on pull requests and `main`
- [x] 1.3 Audit production dependencies and scan tracked files for credentials
- [x] 1.4 Validate whitespace on workflow changes

## Publication

- [x] 2.1 Publish `main` to GitHub Pages through `.github/workflows/pages.yml`
- [x] 2.2 Grant only `pages: write` and `id-token: write` to the deploy job
- [x] 2.3 Derive the site origin and base path from the repository
- [x] 2.4 Build every internal URL through `src/paths.ts`

## Operation

- [x] 3.1 Document manual checkpoints in `docs/DEPLOYMENT.md`
- [x] 3.2 Document local preview under the production base path
- [x] 3.3 Document rollback, retry and later custom-domain attachment
