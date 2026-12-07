import { defineConfig } from 'astro/config';
import { access, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Routes that must exist for local review but never ship.
// `/design-system` stays routable under `npm run dev` because it is the canonical
// rendered design reference; its built output is removed from the artifact so the
// published site does not expose it.
const INTERNAL_ROUTES = ['design-system'];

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
// project site under /<repo>/, so that build keeps a base path. Workers Builds
// serves the zone root and identifies itself with WORKERS_CI=1; it must supply
// its public URL, because canonical and Open Graph URLs are absolute and cannot
// be derived from a static build.
const workersBuild = process.env.WORKERS_CI === '1';
const site = process.env.PUBLIC_SITE_URL || (workersBuild ? undefined : 'https://kintech-ev.github.io');
if (workersBuild && !site) {
  throw new Error(
    'PUBLIC_SITE_URL is required in Workers Builds (Settings > Build > Build variables and secrets): set it to the public URL of this Worker.',
  );
}

export default defineConfig({
  output: 'static',
  site,
  // GitHub Pages serves this repository as a project site under /<repo>/, so the
  // build base must match it. Internal links go through `src/paths.ts`, which
  // reads `import.meta.env.BASE_URL`; moving to the conference domain later only
  // means clearing PUBLIC_BASE_PATH.
  base: process.env.PUBLIC_BASE_PATH || (workersBuild ? '/' : '/camos-ieee'),
  trailingSlash: 'never',
  build: {
    format: 'directory'
  },
  integrations: [excludeInternalRoutes()]
});
