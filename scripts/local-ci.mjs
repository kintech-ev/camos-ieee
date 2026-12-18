#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import process from "node:process";
import { WHITESPACE_PATHS } from "./gate-config.mjs";
const run = (label, cmd, args, env = process.env) => {
  console.log(`\n▶ ${label}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", env });
  if (r.error) {
    console.error(r.error.message);
    process.exit(2);
  }
  if (r.status !== 0) {
    console.error(`${label} failed (${r.status})`);
    process.exit(r.status || 1);
  }
};
run("OpenSpec validation", "npm", ["run", "spec:validate"]);
run("Project CI gate", "npm", ["run", "check"]);
run("Tracked-secret scan", "npm", ["run", "scan:secrets"]);
run("Whitespace in uncommitted sources", "git", [
  "diff",
  "--check",
  "HEAD",
  "--",
  ...WHITESPACE_PATHS,
]);
run("Whitespace in HEAD commit", "git", [
  "show",
  "--check",
  "--format=",
  "HEAD",
  "--",
  ...WHITESPACE_PATHS,
]);
run("Dependency vulnerability audit", "npm", ["audit", "--audit-level=high"]);
run("CodeQL local security-extended", "npm", ["run", "codeql:local"]);
const env = { ...process.env };
delete env.PUBLIC_BASE_PATH;
delete env.WORKERS_CI;
env.PUBLIC_SITE_URL = "https://camos-ieee.lpds-cb4.workers.dev";
run("Cloudflare Workers production build", "npm", ["run", "build"], env);
run("Wrangler deploy dry run", "npx", [
  "--no-install",
  "wrangler",
  "deploy",
  "--dry-run",
]);
console.log("\nLocal CI passed. This did not deploy or upload SARIF.");
