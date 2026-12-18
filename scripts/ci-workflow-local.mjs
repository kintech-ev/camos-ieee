#!/usr/bin/env node
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { OPENSPEC_VERSION, WHITESPACE_PATHS } from "./gate-config.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const flags = new Set(process.argv.slice(2));
const keep = flags.has("--keep");
const skipCodeql = flags.has("--skip-codeql");
const GIT = [
  "-c",
  "user.name=local-ci",
  "-c",
  "user.email=local-ci@example.test",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "core.hooksPath=",
];

function fail(message, exitCode) {
  const error = new Error(message);
  error.exitCode = exitCode;
  throw error;
}
function run(label, cmd, args, options = {}) {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(cmd, args, { stdio: "inherit", ...options });
  if (result.error) fail(`${label}: ${result.error.message}`, 2);
  if (result.status !== 0)
    fail(`${label} failed (${result.status})`, result.status || 1);
}
const git = (args) => {
  const r = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.error) throw new Error(`git ${args[0]}: ${r.error.message}`);
  if (r.status !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout;
};

const dir = await mkdtemp(path.join(os.tmpdir(), "camos-ci-workflow-"));
try {
  console.log(`\n▶ Prepare CI checkout in ${dir}`);
  const archive = spawnSync("git", ["archive", "HEAD"], {
    cwd: root,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (archive.error || archive.status !== 0)
    throw new Error(
      `git archive HEAD failed: ${archive.error?.message || archive.stderr}`,
    );
  console.log("\n▶ Extract HEAD tree");
  const extract = spawnSync("tar", ["-x", "-C", dir], {
    input: archive.stdout,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (extract.error) fail(`Extract HEAD tree: ${extract.error.message}`, 2);
  if (extract.status !== 0)
    fail(`Extract HEAD tree failed (${extract.status})`, extract.status || 1);
  run("Initialize checkout repository", "git", ["init", "-q"], { cwd: dir });
  run("Stage base tree", "git", ["add", "-A"], { cwd: dir });
  run(
    "Commit base tree",
    "git",
    [...GIT, "commit", "-q", "--no-verify", "-m", "base"],
    { cwd: dir },
  );

  const wanted = new Set(
    git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
      .split("\0")
      .filter(Boolean),
  );
  const present = new Set();
  for (const rel of wanted) {
    const target = path.join(dir, rel);
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await cp(path.join(root, rel), target);
      present.add(rel);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  for (const rel of git(["ls-tree", "-r", "-z", "--name-only", "HEAD"])
    .split("\0")
    .filter(Boolean)) {
    if (!present.has(rel)) await rm(path.join(dir, rel), { force: true });
  }
  run("Stage working tree", "git", ["add", "-A"], { cwd: dir });
  run(
    "Commit working tree",
    "git",
    [
      ...GIT,
      "commit",
      "-q",
      "--allow-empty",
      "--no-verify",
      "-m",
      "ci snapshot",
    ],
    { cwd: dir },
  );

  run(
    "Install dependencies (npm ci)",
    "npm",
    ["ci", "--no-audit", "--no-fund"],
    { cwd: dir },
  );
  run(
    "Validate OpenSpec",
    "npx",
    [
      "--yes",
      `@fission-ai/openspec@${OPENSPEC_VERSION}`,
      "validate",
      "--all",
      "--strict",
    ],
    { cwd: dir },
  );
  run("Run mandatory application gate", "npm", ["run", "check"], { cwd: dir });
  run("Scan tracked files for credentials", "npm", ["run", "scan:secrets"], {
    cwd: dir,
  });
  run("Audit production dependencies", "npm", ["audit", "--audit-level=high"], {
    cwd: dir,
  });
  run(
    "Check whitespace in repository sources",
    "git",
    ["show", "--check", "--format=", "HEAD", "--", ...WHITESPACE_PATHS],
    { cwd: dir },
  );

  if (!skipCodeql)
    run("CodeQL local security-extended gate", "npm", ["run", "codeql:local"], {
      cwd: dir,
    });

  console.log(
    "\nLocal workflow CI passed. This did not deploy or upload SARIF.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = error.exitCode || 1;
} finally {
  if (keep) console.log(`Kept checkout at ${dir}`);
  else await rm(dir, { recursive: true, force: true });
}
