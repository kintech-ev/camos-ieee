# CAMoS 2027 Website

Astro website for the International Conference on Connectivity, Automation and Mobile Systems — 2–6 August 2027, Split, Croatia.

## Run locally

Requirements: Node.js 22.12 or newer and npm (CI uses Node 22). No environment variables are needed for local development.

```bash
npm install
npm run dev
```

The site is served under the GitHub Pages base path configured in `astro.config.mjs` (`/camos-ieee` by default):

| Target | URL |
|---|---|
| Public site | http://localhost:4321/camos-ieee |
| `/design-system` | http://localhost:4321/camos-ieee/design-system |

Routes use `trailingSlash: 'never'`, so URLs have no trailing slash: `/camos-ieee`, not `/camos-ieee/`.

To serve at the domain root instead of the `/camos-ieee` base path:

```bash
PUBLIC_BASE_PATH=/ npm run dev
```

Then open http://localhost:4321 and http://localhost:4321/design-system.

`/design-system` is dev-only: `astro.config.mjs` removes it from the production build, so it is not served by `npm run preview` or the published site.

Preview the production build with the real base path:

```bash
npm run build
npm run preview
```

Open the URL printed by `npm run preview` (port 4321 unless busy), under `/camos-ieee`.

Edit conference facts in `src/content.ts` and validate everything with:

```bash
npm run check
```

## Spec workflow

Planning and specs are managed with [OpenSpec](https://github.com/Fission-AI/OpenSpec) (`openspec` CLI):

```bash
openspec list                    # active changes and task progress
openspec new change <name>       # scaffold proposal, delta specs, tasks
openspec status --change <name>  # artifact build order
openspec validate --all          # validate specs and changes
openspec archive <name>          # merge deltas into specs and archive
```

Main specs live in `openspec/specs/<capability>/spec.md`; a change's delta specs live in `openspec/changes/<name>/specs/` and never replace the main spec directly. Project constraints for artifacts are in `openspec/config.yaml`.

## Public pages

- `/`
- `/call-for-papers`
- `/organization`
- `/venue-registration`

`/design-system` is an internal implementation reference. It renders under `npm run dev` and is removed from the production build output by `astro.config.mjs`, so it is not reachable on the published site and is absent from public navigation.

## Where is everything?

| Need | Location |
|---|---|
| Conference facts | `src/content.ts` |
| Routes | `src/pages/` |
| Shared UI | `src/components/` |
| Design tokens and CSS | `src/styles.css` |
| Web artwork | `public/assets/` |
| Product specs | `openspec/specs/` |
| Active changes | `openspec/changes/` |
| Agent entry point | `AGENTS.md` |
| Agent personas | `.agents/personas/` |
| Harness configuration | `harness.config.yaml` |
| Design system, deployment and rollback | `docs/CONSTITUTION.md` |
| Model routing | `model-routing.yaml` |

## Design reference

Primary requested reference: `https://noms2027.ieee-noms.org/`.

The implementation uses a restrained IEEE/NOMS-style conference information architecture while keeping CAMoS identity, content and site artwork. It does not copy NOMS/IEEE event content or claim IEEE sponsorship.

## GitHub Pages deployment

The site is published to `https://kintech-ev.github.io/camos-ieee/` by `.github/workflows/pages.yml` whenever `main` is updated. GitHub Pages serves this repository as a project site, so the build runs under the base path configured in `astro.config.mjs`, and internal links resolve through `src/paths.ts`.

Validate the same gate CI runs:

```bash
npm run check
```

`CI` validates pull requests and non-`main` branch pushes. Publishing happens only through the `Deploy GitHub Pages` workflow and requires the manual checkpoints in [CAMoS deployment documentation](docs/CONSTITUTION.md), which also covers rollback and future custom-domain procedures.

`npm run deploy` is an optional local fallback: it runs the same gate, publishes to Cloudflare Workers, pushes `main`, and verifies both hosts. Publishing itself is automatic — every push to `main` deploys to Cloudflare Workers and GitHub Pages through `.github/workflows/pages.yml`.
