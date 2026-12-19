#!/usr/bin/env node
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditFindings,
  collectFindings,
  readBaseline,
} from "./codeql-findings.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const cli = process.env.CODEQL_BIN || "codeql";
const skipped = new Set(["preview/index.html"]);
const suite =
  "codeql/javascript-queries:codeql-suites/javascript-security-extended.qls";

const tracked = spawnSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (tracked.error)
  throw new Error(
    `codeql:local cannot list tracked files: ${tracked.error.message}`,
  );
if (tracked.status !== 0)
  throw new Error(
    `codeql:local requires a git checkout: ${tracked.stderr || `git ls-files exited ${tracked.status}`}`,
  );

const tmp = await mkdtemp(path.join(os.tmpdir(), "camos-codeql-"));
const sourceRoot = path.join(tmp, "source");
const run = (args, env) => {
  const result = spawnSync(cli, args, { cwd: root, stdio: "inherit", env });
  if (result.error) throw new Error(`${cli}: ${result.error.message}`);
  if (result.status !== 0)
    throw new Error(`${cli} ${args.join(" ")} exited ${result.status}`);
};
try {
  for (const rel of new Set(tracked.stdout.split("\0").filter(Boolean))) {
    if (skipped.has(rel)) continue;
    const target = path.join(sourceRoot, rel);
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await cp(path.join(root, rel), target);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const db = path.join(tmp, "db-javascript-typescript");
  const sarif = path.join(tmp, "javascript-typescript.sarif");
  const createEnv = {
    ...process.env,
    CODEQL_EXTRACTOR_JAVASCRIPT_ALLOW_MINIFIED_FILES: "true",
  };
  run(
    [
      "database",
      "create",
      db,
      "--language=javascript-typescript",
      `--source-root=${sourceRoot}`,
    ],
    createEnv,
  );
  run([
    "database",
    "analyze",
    db,
    suite,
    "--format=sarif-latest",
    `--output=${sarif}`,
  ]);
  const data = JSON.parse(await readFile(sarif, "utf8"));
  if (!Array.isArray(data.runs) || data.runs.length === 0)
    throw new Error("Invalid or empty CodeQL SARIF: no runs");
  const findings = collectFindings(data.runs);
  const baseline = await readBaseline(root);
  const unreviewed = auditFindings(findings, baseline);
  if (unreviewed.length)
    throw new Error(
      `${unreviewed.length} unreviewed CodeQL security finding(s); security-engineer review is required before commit.`,
    );
  if (findings.size)
    console.log(
      `CodeQL: ${findings.size} finding(s), all match documented false-positive approvals.`,
    );
  else console.log("CodeQL security-extended: no security findings.");
} finally {
  await rm(tmp, { recursive: true, force: true });
}
