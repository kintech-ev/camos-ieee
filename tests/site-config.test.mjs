import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const PUBLICATION_URL = "https://camos.ieee.org";
const PUBLICATION_HOST = "camos.ieee.org";

// Astro reads PUBLIC_SITE_URL, PUBLIC_BASE_PATH and WORKERS_CI at module load.
// Evaluate the config in a fresh process so each environment is independent.
const readConfig = (overrides = {}) => {
  const env = { ...process.env };
  delete env.PUBLIC_SITE_URL;
  delete env.PUBLIC_BASE_PATH;
  delete env.WORKERS_CI;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import cfg from './astro.config.mjs'; console.log(JSON.stringify({ site: cfg.site ?? null, base: cfg.base }));",
    ],
    { cwd: root, env, encoding: "utf8" },
  );
};

const resolvedConfig = (overrides) => {
  const result = readConfig(overrides);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout.trim().split("\n").at(-1));
};

test("default publication contract is the camos.ieee.org custom domain at the root", () => {
  const config = resolvedConfig();
  assert.equal(config.site, PUBLICATION_URL);
  assert.equal(config.base, "/");
});

test("public/CNAME host matches the configured publication host", () => {
  const cname = fs
    .readFileSync(path.join(root, "public", "CNAME"), "utf8")
    .trim();
  assert.equal(cname, PUBLICATION_HOST);

  const pages = resolvedConfig({
    PUBLIC_SITE_URL: PUBLICATION_URL,
    PUBLIC_BASE_PATH: "/",
  });
  assert.equal(new URL(pages.site).host, cname);
  assert.equal(pages.base, "/");
});

test("PUBLIC_BASE_PATH accepts root and clean project-site paths, Workers Builds stays at root", () => {
  assert.equal(resolvedConfig({ PUBLIC_BASE_PATH: "" }).base, "/");
  assert.equal(resolvedConfig({ PUBLIC_BASE_PATH: "/" }).base, "/");
  assert.equal(
    resolvedConfig({ PUBLIC_BASE_PATH: "/camos-ieee" }).base,
    "/camos-ieee",
  );
  assert.equal(
    resolvedConfig({ PUBLIC_BASE_PATH: "/camos-ieee/" }).base,
    "/camos-ieee",
  );

  const workers = resolvedConfig({
    WORKERS_CI: "1",
    PUBLIC_SITE_URL: "https://camos-ieee.lpds-cb4.workers.dev",
    PUBLIC_BASE_PATH: "/camos-ieee",
  });
  assert.equal(workers.site, "https://camos-ieee.lpds-cb4.workers.dev");
  assert.equal(workers.base, "/");

  const workersWithoutSite = resolvedConfig({
    WORKERS_CI: "1",
    PUBLIC_BASE_PATH: "/camos-ieee",
  });
  assert.equal(workersWithoutSite.site, null);
  assert.equal(workersWithoutSite.base, "/");
});

test("unsafe PUBLIC_BASE_PATH values fail the build instead of emitting broken links", () => {
  for (const value of [
    "camos-ieee",
    "//evil.example",
    "/../admin",
    "/camos-ieee/../admin",
    "/camos-ieee?next=/admin",
    "/camos-ieee#fragment",
    "/camos-ieee\\admin",
    "/camos ieee",
    "/%2e%2e/admin",
  ]) {
    const result = readConfig({ PUBLIC_BASE_PATH: value });
    assert.notEqual(
      result.status,
      0,
      `expected PUBLIC_BASE_PATH=${JSON.stringify(value)} to fail`,
    );
    assert.match(
      result.stderr,
      /PUBLIC_BASE_PATH/,
      `expected an actionable error for ${JSON.stringify(value)}`,
    );
  }
});

test("Pages workflow and local deploy tooling publish the same origin without npx registry installs", () => {
  const workflow = fs.readFileSync(
    path.join(root, ".github", "workflows", "pages.yml"),
    "utf8",
  );
  assert.match(
    workflow,
    /^\s*PUBLIC_SITE_URL:\s*https:\/\/camos\.ieee\.org\s*$/m,
  );
  assert.match(workflow, /^\s*PUBLIC_BASE_PATH:\s*(["'])\/\1\s*$/m);
  assert.match(workflow, /npx --no-install wrangler deploy/);
  assert.doesNotMatch(workflow, /npx --yes wrangler@/);

  const deploy = fs.readFileSync(
    path.join(root, "scripts", "deploy.mjs"),
    "utf8",
  );
  assert.match(deploy, /PAGES_URL\s*\?\?\s*(["'])https:\/\/camos\.ieee\.org\1/);
  assert.match(deploy, /\[\s*(["'])--no-install\1\s*,\s*WRANGLER/);
  assert.doesNotMatch(deploy, /--yes/);

  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  assert.equal(pkg.devDependencies.wrangler, "4.172.1");
});

test("built artifact uses root-relative links and the camos.ieee.org canonical origin", (t) => {
  const pages = [
    "index.html",
    "call-for-papers/index.html",
    "organization/index.html",
    "venue-registration/index.html",
  ];
  const files = pages.map((page) => path.join(root, "dist", page));
  if (!files.every((file) => fs.existsSync(file))) {
    t.skip("dist/ is not built; run `npm run build` before this test");
    return;
  }
  for (const file of files) {
    const html = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      html,
      /href="\/camos-ieee\//,
      `${file} still uses the legacy project-site base`,
    );
    const hosts = [...html.matchAll(/https?:\/\/[^\s"'<>]+/g)].map(
      ([url]) => new URL(url).host,
    );
    assert.ok(
      hosts.every((host) => host !== "kintech-ev.github.io"),
      `${file} still names the shared organization origin`,
    );
  }
  const home = fs.readFileSync(files[0], "utf8");
  assert.match(home, /href="\/call-for-papers"/);
  assert.match(home, /rel="canonical" href="https:\/\/camos\.ieee\.org\//);
  assert.match(home, /property="og:url" content="https:\/\/camos\.ieee\.org\//);
  assert.match(
    home,
    /property="og:image" content="https:\/\/camos\.ieee\.org\/assets\/split-hero\.webp"/,
  );
});
