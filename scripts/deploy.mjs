import { execFileSync, spawnSync } from "node:child_process";
import process from "node:process";
import { WHITESPACE_PATHS } from "./gate-config.mjs";

// One command publishes the same commit to both hosts: Cloudflare first, then
// GitHub Pages through the workflow triggered by the push.
const BRANCH = "main";
const WRANGLER = "wrangler";
const WORKER_URL = (
  process.env.WORKER_URL ?? "https://camos-ieee.lpds-cb4.workers.dev"
).replace(/\/$/, "");
const PAGES_URL = (process.env.PAGES_URL ?? "https://camos.ieee.org").replace(
  /\/$/,
  "",
);
const PUBLIC_ROUTES = [
  "",
  "call-for-papers",
  "organization",
  "venue-registration",
  "kintech",
];
const PRIVATE_ROUTES = [
  "design-system/",
  "registration-preview/",
  "auth/login/",
  "auth/register/",
  "auth/verify/",
  "register/",
  "participant/",
  "admin/",
  "admin/login/",
];

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const skipPush = args.has("--skip-push") || dryRun;
const skipWait = args.has("--no-wait");

const fail = (message) => {
  console.error(`\nDeploy failed: ${message}`);
  process.exit(1);
};

const capture = (command, commandArgs) =>
  execFileSync(command, commandArgs, { encoding: "utf8" }).trim();

const run = (label, command, commandArgs, options = {}) => {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(command, commandArgs, {
    stdio: "inherit",
    ...options,
  });
  if (result.error) fail(`${label}: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} exited with code ${result.status}`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const remoteHead = () =>
  capture("git", ["ls-remote", "origin", `refs/heads/${BRANCH}`]).split(
    /\s+/,
  )[0] ?? "";

const checkRoutes = async (label, baseUrl, attempts = 6) => {
  console.log(`\n▶ ${label}`);
  let passed = true;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    passed = true;
    for (const route of [...PUBLIC_ROUTES, ...PRIVATE_ROUTES]) {
      const url = `${baseUrl}/${route}`;
      const expected = PRIVATE_ROUTES.includes(route) ? 404 : 200;
      let code;
      try {
        const response = await fetch(url, { redirect: "follow" });
        code = response.status;
      } catch (error) {
        console.error(`  FAIL ${url} — ${error.message}`);
        passed = false;
        continue;
      }
      const ok = code === expected;
      console.log(
        `  ${ok ? "PASS" : "FAIL"} ${url} -> ${code} (expected ${expected})`,
      );
      if (!ok) passed = false;
    }
    if (passed) break;
    if (attempt < attempts) {
      console.log(`  retrying in ${attempt * 5}s…`);
      await sleep(attempt * 5000);
    }
  }
  if (!passed) fail(`${label}: published routes did not match expectations`);
};

const printStep = (label, status) => console.log(`\n${status} ${label}`);

console.log("CAMoS deploy");

// ---------------------------------------------------------------- preflight
try {
  capture("git", ["rev-parse", "--is-inside-work-tree"]);
} catch {
  fail("not inside a git repository");
}

const branch = capture("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== BRANCH) fail(`must be on ${BRANCH}, currently on ${branch}`);
printStep(`branch is ${BRANCH}`, "PASS");

if (capture("git", ["status", "--porcelain"])) {
  fail("working tree is not clean; commit or stash your changes first");
}
printStep("working tree is clean", "PASS");

const remote = remoteHead();
const head = capture("git", ["rev-parse", "HEAD"]);
if (!remote) fail(`origin/${BRANCH} is unreachable`);
try {
  execFileSync("git", ["merge-base", "--is-ancestor", remote, "HEAD"]);
} catch {
  fail(`local ${BRANCH} is behind origin/${BRANCH}; pull or rebase first`);
}
printStep("local branch is up to date with origin", "PASS");

const wrangler = spawnSync("npx", ["--no-install", WRANGLER, "whoami"], {
  stdio: "ignore",
});
if (wrangler.status !== 0)
  fail(
    "wrangler is not installed or not authenticated; run `npm ci` and `npx --no-install wrangler login`",
  );
printStep("wrangler is authenticated", "PASS");

if (!skipPush && !skipWait) {
  const gh = spawnSync("gh", ["auth", "status"], { stdio: "ignore" });
  if (gh.status !== 0) fail("gh is not authenticated; run `gh auth login`");
  printStep("gh is authenticated", "PASS");
}

// ---------------------------------------------------------------- gate
run("release gate", "npm", ["run", "check"]);
printStep("release gate (npm run check)", "PASS");

run("secret scan", "npm", ["run", "scan:secrets"]);
printStep("secret scan", "PASS");

run("dependency audit", "npm", ["audit", "--audit-level=high"]);
printStep("dependency audit", "PASS");

run("whitespace check", "git", [
  "show",
  "--check",
  "--format=",
  "HEAD",
  "--",
  ...WHITESPACE_PATHS,
]);
printStep("whitespace check", "PASS");

// ---------------------------------------------------------------- cloudflare
// The Worker serves the zone root, so the build gets the Worker URL and no base
// path. A stale PUBLIC_BASE_PATH or WORKERS_CI from the shell would produce the
// wrong links and canonical URLs.
const cloudflareEnv = { ...process.env };
delete cloudflareEnv.PUBLIC_BASE_PATH;
delete cloudflareEnv.WORKERS_CI;
cloudflareEnv.PUBLIC_SITE_URL = WORKER_URL;

run("build for Cloudflare Workers", "npm", ["run", "build"], {
  env: cloudflareEnv,
});
printStep("build for Cloudflare Workers", "PASS");

run("wrangler deploy", "npx", [
  "--no-install",
  WRANGLER,
  "deploy",
  ...(dryRun ? ["--dry-run"] : []),
]);
printStep(`wrangler deploy${dryRun ? " (dry run)" : ""}`, "PASS");

if (!dryRun) await checkRoutes("Cloudflare routes", WORKER_URL);

if (skipPush) {
  printStep("git push", dryRun ? "NOT RUN (dry run)" : "SKIPPED (--skip-push)");
  printStep("GitHub Pages verification", "NOT RUN (no push)");
  console.log("\nDeploy complete.");
  process.exit(0);
}

// ---------------------------------------------------------------- push
const push = head !== remote;
run("git push", "git", ["push", "origin", BRANCH]);
printStep("git push", push ? "PASS" : "PASS (nothing to push)");

if (!push) {
  printStep("GitHub Pages verification", "NOT RUN (no new commit)");
  console.log("\nDeploy complete.");
  process.exit(0);
}

if (skipWait) {
  printStep("GitHub Pages verification", "NOT RUN (--no-wait)");
  console.log("\nDeploy complete.");
  process.exit(0);
}

// ---------------------------------------------------------------- pages
const runId = await (async () => {
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    const list = spawnSync(
      "gh",
      [
        "run",
        "list",
        "--workflow",
        "pages.yml",
        "--commit",
        head,
        "--json",
        "databaseId",
        "--limit",
        "1",
      ],
      { encoding: "utf8" },
    );
    if (list.status === 0) {
      const runs = JSON.parse(list.stdout || "[]");
      if (runs[0]?.databaseId) return runs[0].databaseId;
    }
    await sleep(5000);
  }
  return null;
})();

if (!runId) fail("the push did not create a GitHub Pages workflow run");

run("wait for GitHub Pages workflow", "gh", [
  "run",
  "watch",
  String(runId),
  "--exit-status",
  "--interval",
  "10",
]);
printStep("GitHub Pages workflow", "PASS");

await checkRoutes("GitHub Pages routes", PAGES_URL);

console.log("\nDeploy complete.");
