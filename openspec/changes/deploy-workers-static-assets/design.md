## Context

The site is a fully prerendered Astro build (`output: 'static'`). GitHub Pages serves it as a project site under `/camos-ieee/`; Workers Static Assets serves the same files at the zone root. Workers Builds settings live in the Cloudflare dashboard, not in the repository, so only the Worker configuration and the build's environment handling can be versioned.

## Goals / Non-Goals

- Goals: one artifact valid on both hosts, Pages untouched, Worker deploy reproducible from the repository, fail-closed when the Worker URL is unknown.
- Non-Goals: SSR, a Worker script, bindings, custom domains, removing Pages, or changing CI/CD ownership.

## Decisions

1. `wrangler.jsonc` uses `assets.directory: ./dist` with no `main`, because no request-time logic is needed. `not_found_handling: 404-page` serves the generated `404.html` with a 404 status.
2. Workers Builds injects `WORKERS_CI=1`; `astro.config.mjs` keys the base path off it. Pages sets `PUBLIC_BASE_PATH` explicitly, so its output cannot drift.
3. `PUBLIC_SITE_URL` is required for Workers builds. Canonical and Open Graph URLs are absolute; guessing a `workers.dev` hostname would publish wrong metadata.
4. Pages workflow stays as-is; it is the primary production URL until a custom domain is attached.

## Risks / Trade-offs

- Two public URLs for one commit: acceptable while Pages remains the documented primary.
- A dashboard-side change (removing build variables) fails the Worker build loudly; no silent mispublish.

## Migration Plan

Merge the configuration; the next push builds on both hosts. Roll back by removing `wrangler.jsonc`, which stops the Worker deploy without touching Pages.

## Open Questions

Final Worker hostname or custom domain, to be set in Workers Builds as `PUBLIC_SITE_URL`.
