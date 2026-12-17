# CAMoS Website Constitution

1. One obvious place for each thing.
2. Keep the repository shallow and predictable.
3. `src/content.ts` is the source of truth for conference facts.
4. `src/styles.css` is the canonical visual system.
5. `/design-system` is the canonical rendered design reference; it renders in local development (`npm run dev`) and is intentionally excluded from the production build artifact.
6. Use Astro statically by default; add client JavaScript only for real interaction.
7. Do not invent conference information to fill layouts.
8. Pending details must be visibly marked as pending.
9. The NOMS 2027 website is a UX/information-architecture inspiration, not a source of copied branding or assets.
10. CAMoS branding and its Connectivity/Automation/Mobile Systems identity remain primary.
11. Accessibility, keyboard operation, responsive layouts, and readable contrast are release requirements.
12. Prefer typography and spacing over excessive borders and card grids.
13. New directories require a demonstrated need.
14. Every common workflow has one obvious command.
15. `npm run check` is the release gate.

# CAMoS deployment

This repository publishes the existing static Astro site to GitHub Pages and Cloudflare Workers from one GitHub Actions workflow. GitHub remains the source repository and the GitHub Pages origin; Cloudflare is an additional static-assets target served by its own Worker.

## Environments

| Environment | Source | URL | Purpose |
|---|---|---|---|
| Preview | Pull request | n/a — pull requests are validated only | Review an unmerged change before merge |
| Production (GitHub Pages) | `main` | `https://camos.ieee.org/` | Public release |
| Production (Cloudflare Workers) | `main` | `https://camos-ieee.lpds-cb4.workers.dev` | Secondary publication of the same commit |

GitHub Pages publishes one site per repository. There is no separate preview or staging hostname: an unmerged change is reviewed with `npm run dev` locally, and only `main` is deployed. The `dev` branch, if used, is validated by CI but never published.

## Cloudflare Workers

`wrangler.jsonc` declares an assets-only Worker: `assets.directory` is `./dist` and `not_found_handling` serves the generated `404.html`. The `cloudflare` job in `.github/workflows/pages.yml` deploys it automatically on every push to `main`, after the same build job that validates the release gate:

- Build command: `npm ci` then `npm run build`
- Deploy command: `npx --no-install wrangler deploy` (the lockfile-pinned `wrangler` devDependency installed by `npm ci`)
- `PUBLIC_SITE_URL`: `https://camos-ieee.lpds-cb4.workers.dev` by default, overridable with the repository variable `CLOUDFLARE_WORKER_URL`
- `PUBLIC_BASE_PATH`: empty, so the site is served at the zone root

Required repository secrets: `CLOUDFLARE_API_TOKEN` (Workers Scripts edit permission) and `CLOUDFLARE_ACCOUNT_ID`. The job fails with an actionable message when either is missing.

`astro.config.mjs` also supports `WORKERS_CI=1` for Workers Builds, which serves the site at the zone root and ignores `PUBLIC_BASE_PATH`. The `cloudflare` job does not use Workers Builds. The GitHub Pages job sets `PUBLIC_BASE_PATH=/` explicitly for the custom-domain root, so both targets stay correct from the same commit. `npm run dev` also serves at the root (`http://localhost:4321/`).

## Publication origin and base path

The GitHub Pages site publishes at the custom domain `https://camos.ieee.org/`, declared by `public/CNAME`. `astro.config.mjs` therefore reads two environment values:

- `site` — the public origin (`PUBLIC_SITE_URL`), defaulting to `https://camos.ieee.org` for local and Pages builds.
- `base` — the publication path (`PUBLIC_BASE_PATH`), defaulting to `/`.

The Pages job sets `PUBLIC_SITE_URL=https://camos.ieee.org` and `PUBLIC_BASE_PATH=/`; the `cloudflare` job sets `PUBLIC_BASE_PATH` empty for the zone root. `astro.config.mjs` accepts only `/` or a clean absolute path such as `/camos-ieee`; protocol-relative, traversal, query, fragment, whitespace and backslash values fail the build instead of emitting broken links. Workers Builds (`WORKERS_CI=1`) always uses `/` so it cannot inherit a stale base. In the dev server only, a `/camos-ieee` prefix and trailing slashes are rewritten to the root, so old bookmarks keep working. Every internal link, asset URL, canonical link and Open Graph URL is built through `src/paths.ts`, which reads `import.meta.env.BASE_URL`. Root-relative paths such as `/call-for-papers` are not written directly in components: they are wrapped in `withBase()` so they resolve under the base path.

Consequence: **`public/CNAME`, `PUBLIC_SITE_URL` in `.github/workflows/pages.yml`, the `PAGES_URL` default in `scripts/deploy.mjs` and the default `site` in `astro.config.mjs` must name the same host.** A repository rename no longer changes the publication path.

## Manual setup checkpoints

These account actions are intentionally manual and must be completed by an authorized release owner:

1. Enable GitHub Actions for the repository.
2. Confirm the repository remote points at the intended repository and that `public/CNAME` still names `camos.ieee.org`. If the custom domain changes, update `public/CNAME`, `PUBLIC_SITE_URL` in `.github/workflows/pages.yml` and the default `site` in `astro.config.mjs` together.
3. In repository **Settings → Pages**, set **Source** to **GitHub Actions** and the **Custom domain** to `camos.ieee.org` (matching `public/CNAME`), then complete DNS and TLS verification. Do not select a branch, and do not create a second site or change the application architecture.
4. Keep the repository public, or confirm the organization plan allows Pages for private repositories.
5. Protect `main` and require the `Deploy GitHub Pages / Build site` check before merge.
6. Configure the `github-pages` environment. Restrict it to protected branches, and add required reviewers if organizational policy requires approval before publication.
7. Keep Pages write access out of any workflow other than `.github/workflows/pages.yml`.
8. Add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` so the `cloudflare` job can deploy. Optionally set the repository variable `CLOUDFLARE_WORKER_URL` when the Worker hostname changes.
9. Confirm the Worker `camos-ieee` exists in the Cloudflare account and its `workers.dev` route is enabled.

No token, account credential, or private authorization value belongs in this repository, `.env` files, build output, or workflow logs. The Pages deploy job uses the automatically provisioned `GITHUB_TOKEN` with the `pages: write` and `id-token: write` permissions only. The `cloudflare` job reads its credentials exclusively from the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

## Workflow behavior

- `CI` runs `npm run check`, a high-severity dependency audit, a tracked-file secret scan, and whitespace validation on pull requests and on every non-`main` branch push.
- `Deploy GitHub Pages` runs on `main` and can be started manually with `workflow_dispatch`.
- The build job runs `npm run check` and the high-severity dependency audit again before publishing, then uploads `dist` as the Pages artifact.
- The deploy job publishes that artifact to the `github-pages` environment and exposes the resulting URL.
- The `cloudflare` job rebuilds at the zone root with the Worker URL and runs `npx --no-install wrangler deploy` using the lockfile-installed binary, then verifies the published Worker routes.
- Pull requests from forks receive CI without any deployment, because the Pages permissions are not granted to untrusted workflows.

## Local verification

Run the same gate used by CI:

```bash
npm run check
```

To reproduce the deployed build exactly, including the origin and root base:

```bash
PUBLIC_SITE_URL=https://camos.ieee.org PUBLIC_BASE_PATH=/ npm run build
```

Preview the result locally with `npm run preview`.

## Local deploy command

Publishing is automatic: a push to `main` deploys to Cloudflare Workers and GitHub Pages. The local command is only a fallback and a pre-push check.

`npm run deploy` runs the release gate, the secret scan, the dependency audit and the whitespace check, builds for the Workers root, deploys to Cloudflare, verifies the published Worker routes, pushes `main`, waits for the `Deploy GitHub Pages` workflow and verifies the Pages routes. It refuses to run on a dirty tree, off `main`, or when `main` is behind `origin/main`.

The environment is derived locally: `WORKER_URL` (default `https://camos-ieee.lpds-cb4.workers.dev`) is used as `PUBLIC_SITE_URL` for the Worker build, and `PAGES_URL` (default `https://camos.ieee.org`) is used for Pages verification.

`npm run deploy:cloudflare` deploys only the Worker and skips the push. `--dry-run` stops before uploading, `--skip-push` skips the push, and `--no-wait` skips waiting for the Pages workflow.

## Post-deploy verification

After a production deployment, verify `/`, `/call-for-papers`, `/organization` and `/venue-registration` on the production URL, plus the `/kintech` redirect target. `/design-system` is an internal dev-only reference and MUST return 404 in production; treat its presence as a failed deployment.

## Rollback and retry

1. Stop or revert the promotion source in GitHub so another deployment is not queued unintentionally.
2. In the repository's **Actions** tab, open the last successful `Deploy GitHub Pages` run for the known-good commit and re-run it. Re-running the deploy job republishes that artifact.
3. If the artifact is no longer retained, revert the offending commit on `main` and let the workflow deploy the reverted state.
4. Re-run the post-deploy verification list above.
5. For a transient failure, rerun the failed job after confirming the Pages source is still set to **GitHub Actions** and the `github-pages` environment is unchanged.

GitHub Pages keeps a deployment history per environment; a rollback must not edit conference facts or require a website rebuild.

## Custom domain

The Pages site publishes at the custom domain `https://camos.ieee.org/`, declared by `public/CNAME`, with `PUBLIC_BASE_PATH=/`. Keep `public/CNAME`, `PUBLIC_SITE_URL` in `.github/workflows/pages.yml`, the `PAGES_URL` default in `scripts/deploy.mjs` and the default `site` in `astro.config.mjs` aligned to the same host; if the custom domain changes, update all four values together and redeploy. Links, assets and canonicals follow `import.meta.env.BASE_URL` automatically.

Do not purchase or register a domain as part of repository automation, and do not remove `https://camos.ieee.org` as the deployment verification URL while it is the published origin.

# CAMoS 2027 Website Design System

The implemented and authoritative visual reference is available at `/design-system` in local development (`npm run dev`). That route is internal and is excluded from the production build artifact.

## Direction

The requested visual reference is the NOMS 2027 conference site. CAMoS follows that **type of conference hierarchy** rather than copying its identity: institutional top bar, conference masthead, blue navigation, place-based hero, content + sidebar pages, restrained components, administrative tables and a dark footer.

## Tokens

- Institutional navy: `#071B2F`, `#0B2D4D`
- Conference/IEEE-like blue: `#00629B`
- Automation: `#13855B`
- Mobile Systems: `#D86A1F`
- Connectivity: `#0A73B7`
- Soft surface: `#F5F8FA`
- Border: `#D7E0E7`
- Maximum container: `1180px`
- Desktop sidebar: `340px`
- Reading width: `72ch`
- Default radius: `2–4px`
- Legibility floor: `--text-xs` (13px) is the smallest rendered text; `--text-sm` (14px) for secondary text; body copy stays at 16px

## Accessibility rules that constrain the visuals

- Links are underlined wherever they appear next to non-link text, so they are never identified by color alone.
- Links on navy surfaces use `--link-on-dark`; the default link blue reaches only 2.67:1 there.
- Focus ring color follows the surface the control sits on, not the control's own background, because the outline is drawn outside the element.
- Tables keep `display: table` at every width and use `scope` on headers; horizontal overflow is handled by a focusable, labelled `.table-scroll` region.
- Decorative glyphs are hidden from assistive technology or drawn with CSS rather than generated text content.
- Interactive targets are at least 24x24 CSS px, except links inline within a sentence.
- One `h1` per page.

## Component vocabulary

Header, masthead, primary navigation, hero/page hero, announcement strip, content/sidebar grid, sidebar panel, notice, theme card, fact strip, tables, status badges, buttons, footer.

Do not create another visual vocabulary without updating the live design-system page and the active spec.

# CAMoS Development Harness

The harness exists to reduce decisions, not create more process.

## Workflow

```text
openspec list (active change)
   ↓
select one unchecked task in openspec/changes/<name>/tasks.md
   ↓
route to the smallest capable model
   ↓
inspect only relevant files
   ↓
implement smallest complete change
   ↓
npm run check
   ↓
review visual/content risk when required
   ↓
mark task complete
   ↓
openspec archive <name> once every task is done
```

Planning lives in OpenSpec: `openspec/changes/<name>/proposal.md`, delta specs, optional `design.md`, and `tasks.md`. Main specs in `openspec/specs/` are the durable contract and are updated by `openspec archive` or the sync workflow, never edited as a delta.

## Quality gates

### Every change
- source is scoped to the requested task
- conference facts still come from `src/content.ts`
- no stale dates or KINTECH route introduced

### UI change
- compare with `/design-system` (local dev only; excluded from the production build)
- test desktop and mobile behavior
- check keyboard focus, heading order, overflow and text wrapping

### Content change
- distinguish confirmed, planned, pending and open information
- never turn provisional wording into a guarantee

### Pre-release
- run `npm run check`
- review all four public routes
- verify external links before enabling them
- deploy preview before production domain attachment

## Agent roles

- **fast**: wording, metadata, small content edits
- **coding**: Astro/CSS implementation and contained refactors
- **reasoning**: information architecture, cross-page design, difficult debugging
- **reviewer**: read-only adversarial review before release or after major visual changes

The reviewer does not edit. It returns concrete evidence and a bounded correction list.
