import { defineConfig } from 'astro/config';
import { access, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Routes that must exist for local review but never ship.
// `/design-system` stays routable under `npm run dev` because it is the canonical
// rendered design reference; its built output is removed from the artifact so the
// published site does not expose it.
const INTERNAL_ROUTES = ['design-system','registration-preview','auth','register','participant','admin'];

const exists = async (target) => {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
};

const excludeInternalRoutes = () => ({
  name: 'exclude-internal-routes',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const outDir = fileURLToPath(dir);
      for (const route of INTERNAL_ROUTES) {
        const candidates = [join(outDir, route), join(outDir, `${route}.html`)];
        for (const candidate of candidates) {
          await rm(candidate, { recursive: true, force: true });
        }
        // Removal is only meaningful if the artifact is checked afterwards:
        // a renamed route or a different build format must fail the build, not
        // silently publish the internal reference.
        for (const candidate of candidates) {
          if (await exists(candidate)) {
            throw new Error(
              `Internal route survived removal: ${candidate}. The public artifact must not contain /${route}.`,
            );
          }
        }
        logger.info(`Verified internal route absent from build output: /${route}`);
      }
    },
  },
});

// Two hosts publish the same artifact. GitHub Pages serves the repository as a
// project site under /<repo>/ and supplies PUBLIC_BASE_PATH; every other mode
// (local dev, local build, Workers Builds) serves the zone root. Workers Builds
// identifies itself with WORKERS_CI=1 and must not inherit a stale base path.
const workersBuild = process.env.WORKERS_CI === '1';
const site =
  process.env.PUBLIC_SITE_URL ||
  (workersBuild ? undefined : 'https://kintech-ev.github.io');
if (workersBuild && !process.env.PUBLIC_SITE_URL) {
  console.warn(
    '[build] PUBLIC_SITE_URL is not set in Workers Builds, so canonical and Open Graph URLs are omitted. Set it under Settings > Build > Build variables to the public Worker URL.',
  );
}

// Local development serves the site at the root, but bookmarks, old instructions
// and copied GitHub Pages URLs use the `/camos-ieee` prefix or a trailing slash.
// Rewrite both in the dev server only; the build output is untouched.
const devUrlAliases = () => ({
  name: 'dev-url-aliases',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url) {
        const [pathname, query] = req.url.split('?');
        let target = pathname;
        if (target === '/camos-ieee') target = '/';
        else if (target.startsWith('/camos-ieee/')) target = target.slice('/camos-ieee'.length);
        if (target.length > 1) target = target.replace(/\/+$/, '') || '/';
        req.url = query ? `${target}?${query}` : target;
      }
      next();
    });
  },
});

export default defineConfig({
  output: 'static',
  site,
  // Internal links go through `src/paths.ts`, which reads
  // `import.meta.env.BASE_URL`; the Pages workflow passes /<repo>.
  base: workersBuild ? '/' : process.env.PUBLIC_BASE_PATH || '/',
  trailingSlash: 'ignore',
  build: {
    format: 'directory'
  },
  integrations: [excludeInternalRoutes()],
  vite: { plugins: [devUrlAliases()] }
});
