import { defineConfig } from "astro/config";
import { access, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { pingAppwrite } from "./scripts/appwrite-client.mjs";

// Routes that must exist for local review but never ship.
// `/design-system` stays routable under `npm run dev` because it is the canonical
// rendered design reference; its built output is removed from the artifact so the
// published site does not expose it.
const INTERNAL_ROUTES = [
  "design-system",
  "registration-preview",
  "auth",
  "register",
  "participant",
  "admin",
];

const exists = async (target) => {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
};

const excludeInternalRoutes = () => ({
  name: "exclude-internal-routes",
  hooks: {
    "astro:build:done": async ({ dir, logger }) => {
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
        logger.info(
          `Verified internal route absent from build output: /${route}`,
        );
      }
    },
  },
});

// Two hosts publish the same artifact. GitHub Pages serves the site on the
// custom domain declared by public/CNAME (https://camos.ieee.org), at the root;
// Cloudflare serves the same zone root. A project-site base path is still
// accepted through PUBLIC_BASE_PATH, but only as a clean absolute path: an
// unsafe value fails the build instead of silently emitting broken links.
// Workers Builds identifies itself with WORKERS_CI=1 and must not inherit a
// stale base path.
const workersBuild = process.env.WORKERS_CI === "1";
const DEFAULT_SITE_URL = "https://camos.ieee.org";

const normalizeBasePath = (value) => {
  const raw = (value ?? "").trim();
  if (raw === "" || raw === "/") return "/";
  if (!raw.startsWith("/")) {
    throw new Error(`PUBLIC_BASE_PATH must start with "/": ${raw}`);
  }
  if (raw.startsWith("//")) {
    throw new Error(`PUBLIC_BASE_PATH must not be protocol-relative: ${raw}`);
  }
  if (/[?#\s\\]/.test(raw)) {
    throw new Error(`PUBLIC_BASE_PATH contains an unsafe character: ${raw}`);
  }
  const segments = raw.split("/").filter(Boolean);
  for (const segment of segments) {
    if (
      segment === "." ||
      segment === ".." ||
      !/^[A-Za-z0-9._~-]+$/.test(segment)
    ) {
      throw new Error(
        `PUBLIC_BASE_PATH contains an unsafe path segment: ${raw}`,
      );
    }
  }
  return segments.length ? `/${segments.join("/")}` : "/";
};

const base = workersBuild
  ? "/"
  : normalizeBasePath(process.env.PUBLIC_BASE_PATH);
const site =
  process.env.PUBLIC_SITE_URL || (workersBuild ? undefined : DEFAULT_SITE_URL);
if (workersBuild && !process.env.PUBLIC_SITE_URL) {
  console.warn(
    "[build] PUBLIC_SITE_URL is not set in Workers Builds, so canonical and Open Graph URLs are omitted. Set it under Settings > Build > Build variables to the public Worker URL.",
  );
}

// Local development serves the site at the root, but legacy bookmarks, old
// instructions and previously copied GitHub Pages URLs use the `/camos-ieee`
// prefix or a trailing slash. Rewrite both in the dev server only; the build
// output is untouched.
const devUrlAliases = () => ({
  name: "dev-url-aliases",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url) {
        const [pathname, query] = req.url.split("?");
        let target = pathname;
        if (target === "/camos-ieee") target = "/";
        else if (target.startsWith("/camos-ieee/"))
          target = target.slice("/camos-ieee".length);
        if (target.length > 1) target = target.replace(/\/+$/, "") || "/";
        req.url = query ? `${target}?${query}` : target;
      }
      next();
    });
  },
});

const devAppwritePing = () => ({
  name: "dev-appwrite-ping",
  apply: "serve",
  configureServer() {
    void pingAppwrite();
  },
});

export default defineConfig({
  output: "static",
  site,
  // Internal links go through `src/paths.ts`, which reads
  // `import.meta.env.BASE_URL`. The custom-domain Pages build and the Cloudflare
  // Worker build both serve the root; PUBLIC_BASE_PATH is validated above for
  // any deliberate project-site path.
  base,
  trailingSlash: "ignore",
  build: {
    format: "directory",
  },
  integrations: [excludeInternalRoutes()],
  vite: { plugins: [devUrlAliases(), devAppwritePing()] },
});
