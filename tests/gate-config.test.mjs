import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  OPENSPEC_VERSION,
  OPENGREP_VERSION,
  WHITESPACE_PATHS,
} from "../scripts/gate-config.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const pkg = JSON.parse(read("package.json"));
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isolatedGitEnv = () => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
  env.GIT_CONFIG_GLOBAL = "/dev/null";
  env.GIT_CONFIG_NOSYSTEM = "1";
  return env;
};

test("pre-commit hook is executable and installed through the hook installer", () => {
  assert.ok(
    fs.statSync(path.join(root, ".githooks/pre-commit")).mode & 0o111,
    ".githooks/pre-commit must be executable",
  );
  assert.equal(pkg.scripts["hooks:install"], "node scripts/install-hooks.mjs");
  assert.equal(
    pkg.scripts["spec:validate"],
    "openspec validate --all --strict",
  );
});

test("the installed hook blocks a commit that has no security review receipt", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-hook-"));
  const gitEnv = isolatedGitEnv();
  const git = (args) =>
    spawnSync("git", args, { cwd: dir, encoding: "utf8", env: gitEnv });
  try {
    assert.equal(git(["init", "-q"]).status, 0);
    fs.mkdirSync(path.join(dir, ".githooks"), { recursive: true });
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.copyFileSync(
      path.join(root, ".githooks/pre-commit"),
      path.join(dir, ".githooks/pre-commit"),
    );
    fs.copyFileSync(
      path.join(root, "scripts/install-hooks.mjs"),
      path.join(dir, "scripts/install-hooks.mjs"),
    );
    fs.writeFileSync(path.join(dir, ".gitignore"), ".security/\n");
    const install = spawnSync(process.execPath, ["scripts/install-hooks.mjs"], {
      cwd: dir,
      encoding: "utf8",
      env: gitEnv,
    });
    assert.equal(install.status, 0, install.stderr);
    assert.equal(
      git(["config", "--get", "core.hooksPath"]).stdout.trim(),
      ".githooks",
    );
    assert.ok(
      fs.statSync(path.join(dir, ".githooks/pre-commit")).mode & 0o111,
      "installer makes the hook executable",
    );
    assert.equal(git(["add", ".gitignore"]).status, 0);
    const commit = git([
      "-c",
      "user.name=T",
      "-c",
      "user.email=t@example.test",
      "commit",
      "-m",
      "init",
    ]);
    assert.notEqual(
      commit.status,
      0,
      "hook must reject a commit without a review receipt",
    );
    assert.match(commit.stderr, /security-engineer/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("installed hook validates a staged diff larger than the default spawnSync buffer", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-hook-big-"));
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "camos-hook-bin-"));
  const gitEnv = {
    ...isolatedGitEnv(),
    PATH: bin + path.delimiter + process.env.PATH,
  };
  const git = (args) =>
    spawnSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: gitEnv,
      maxBuffer: 64 * 1024 * 1024,
    });
  try {
    assert.equal(git(["init", "-q"]).status, 0);
    fs.mkdirSync(path.join(dir, ".githooks"), { recursive: true });
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(dir, ".security"), { recursive: true });
    fs.copyFileSync(
      path.join(root, ".githooks/pre-commit"),
      path.join(dir, ".githooks/pre-commit"),
    );
    fs.copyFileSync(
      path.join(root, "scripts/install-hooks.mjs"),
      path.join(dir, "scripts/install-hooks.mjs"),
    );
    fs.writeFileSync(path.join(dir, ".gitignore"), ".security/\n");
    assert.equal(
      spawnSync(process.execPath, ["scripts/install-hooks.mjs"], {
        cwd: dir,
        encoding: "utf8",
        env: gitEnv,
      }).status,
      0,
    );
    fs.writeFileSync(path.join(dir, "big.txt"), "x".repeat(1200000) + "\n");
    assert.equal(git(["add", "big.txt", ".gitignore"]).status, 0);
    const diff = git(["diff", "--cached", "--binary"]);
    assert.ok(
      diff.stdout.length > 1024 * 1024,
      "fixture diff must exceed the default 1 MiB buffer",
    );
    const hash = createHash("sha256")
      .update(Buffer.from(diff.stdout, "utf8"))
      .digest("hex");
    fs.writeFileSync(
      path.join(dir, ".security/pre-commit-review.json"),
      JSON.stringify({
        reviewer: "security-engineer",
        staged_diff_sha256: hash,
        verdict: "pass",
        findings: [],
      }),
    );
    fs.writeFileSync(path.join(bin, "npm"), "#!/bin/sh\nexit 0\n", {
      mode: 0o755,
    });
    const commit = git([
      "-c",
      "user.name=T",
      "-c",
      "user.email=t@example.test",
      "commit",
      "-m",
      "large diff",
    ]);
    assert.equal(commit.status, 0, commit.stderr + commit.stdout);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(bin, { recursive: true, force: true });
  }
});

test("whitespace gates share one scope across local CI, workflows and deploy", () => {
  for (const file of [
    ".github/workflows/ci.yml",
    ".github/workflows/pages.yml",
  ]) {
    const line = read(file).match(
      /git show --check --format= HEAD -- (.+)/,
    )?.[1];
    assert.ok(line, `${file} declares the whitespace gate`);
    assert.deepEqual(
      line.trim().split(/\s+/),
      [...WHITESPACE_PATHS],
      `${file} whitespace scope`,
    );
  }
  assert.match(read("scripts/local-ci.mjs"), /WHITESPACE_PATHS/);
  assert.match(read("scripts/deploy.mjs"), /WHITESPACE_PATHS/);
  for (const required of ["workers", "tests", "src", "scripts"])
    assert.ok(WHITESPACE_PATHS.includes(required), required);
});

test("OpenGrep gate pins the engine version and fails closed on a different version", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(
    ci,
    new RegExp(`releases/download/v${escape(OPENGREP_VERSION)}/opengrep_linux`),
  );
  assert.match(
    ci,
    /echo "[0-9a-f]{64}  \$RUNNER_TEMP\/opengrep" \| sha256sum -c -/,
  );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "camos-opengrep-"));
  try {
    fs.writeFileSync(path.join(tmp, "opengrep"), "#!/bin/sh\necho 9.9.9\n", {
      mode: 0o755,
    });
    const result = spawnSync(process.execPath, ["scripts/scan-opengrep.mjs"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: `${tmp}:${process.env.PATH}` },
    });
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      new RegExp(
        `OpenGrep ${escape(OPENGREP_VERSION)} is required; found 9\\.9\\.9`,
      ),
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("harness lists mandatory gates and validates OpenSpec strictly", () => {
  const harness = read("harness.config.yaml");
  assert.match(harness, /spec_validate: openspec validate --all --strict/);
  for (const gate of [
    "content_guard",
    "test_security",
    "opengrep_security",
    "codeql_security",
    "secret_scan",
    "astro_typecheck",
    "production_build",
    "site_config",
  ]) {
    assert.ok(harness.includes(`- ${gate}`), gate);
  }
  assert.match(
    read(".github/workflows/ci.yml"),
    new RegExp(`@fission-ai/openspec@${escape(OPENSPEC_VERSION)}`),
  );
  assert.ok(pkg.scripts["spec:validate"].includes("--all --strict"));
});

test("tracked preview embeds the current client script, styles and matching CSP hash", () => {
  const client = read("src/portal/client.js").replace(
    /<\/script/gi,
    "<\\/script",
  );
  const hash = createHash("sha256").update(client).digest("base64");
  const html = read("preview/index.html");
  assert.ok(
    html.includes(`script-src 'sha256-${hash}'`),
    "preview CSP hash must match src/portal/client.js; run npm run portal:preview",
  );
  assert.ok(
    html.includes(`<script>${client}</script>`),
    "preview must embed the current client script; run npm run portal:preview",
  );
  assert.ok(
    html.includes(`<style>${read("src/styles.css")}</style>`),
    "preview must embed the current stylesheet; run npm run portal:preview",
  );
});

test("CodeQL gate analyzes tracked dense source and excludes the generated preview", () => {
  const script = read("scripts/codeql/codeql-local.mjs");
  assert.match(
    script,
    /CODEQL_EXTRACTOR_JAVASCRIPT_ALLOW_MINIFIED_FILES:\s*["']true["']/,
    "dense modules must be extracted",
  );
  assert.match(
    script,
    /preview\/index\.html/,
    "generated preview is excluded because its sources are analyzed",
  );
  assert.match(
    script,
    /codeql-suites\/javascript-security-extended\.qls/,
    "suite reference must resolve against the installed pack",
  );
  assert.match(
    script,
    /["']git["']\s*,\s*\[\s*["']ls-files["']\s*,\s*["']-z["']\s*,\s*["']--cached["']\s*,\s*["']--others["']\s*,\s*["']--exclude-standard["']\s*,?\s*\]/,
    "database is built from the source tree git would commit",
  );
});

test("CodeQL workflow blocks on the SARIF artifact instead of requiring the CLI in the gate job", () => {
  const workflow = read(".github/workflows/codeql.yml").replace(
    /^\s*#.*$/gm,
    "",
  );
  const [analyzePart, gatePart] = workflow.split(/\n  gate:\n/);
  assert.ok(
    analyzePart && gatePart,
    "workflow must define separate analyze and gate jobs",
  );
  const sourceStep = analyzePart
    .split("      - name: Check out source")[1]
    ?.split("\n      - name:")[0];
  assert.ok(sourceStep, "analysis must check out the PR source");
  assert.doesNotMatch(
    sourceStep,
    /\b(?:ref|path):/,
    "analysis source must remain the default PR merge checkout",
  );
  assert.match(
    analyzePart,
    /name: Check out trusted CodeQL configuration\n\s+uses: actions\/checkout@[0-9a-f]{40}[^\n]*\n\s+with:\n\s+ref:\s*\$\{\{\s*github\.event\.pull_request\.base\.sha\s*\|\|\s*github\.sha\s*\}\}\n\s+path:\s*codeql-policy\n\s+sparse-checkout:\s*\.github\/codeql\/codeql-config\.yml/,
    "CodeQL configuration must come from the trusted base commit",
  );
  assert.match(
    analyzePart,
    /name: Reserve trusted CodeQL configuration path[\s\S]*?if \[\[ -e codeql-policy \|\| -L codeql-policy \]\]/,
    "trusted policy checkout must fail rather than overwrite a PR-owned path",
  );
  assert.match(
    analyzePart,
    /name: Reserve trusted CodeQL configuration path[\s\S]*?if \[\[ -e \.codeql-config\.yml \|\| -L \.codeql-config\.yml \]\]/,
    "trusted configuration must fail rather than overwrite or follow a PR-owned file, directory or symlink",
  );
  assert.match(
    analyzePart,
    /name: Prepare trusted CodeQL configuration[\s\S]*?cp codeql-policy\/\.github\/codeql\/codeql-config\.yml[\s\S]*?paths-ignore:\s*\n\s+- preview\/index\.html/,
    "missing base configuration must use the fixed preview-only fallback",
  );
  assert.match(
    analyzePart,
    /name: Prepare trusted CodeQL configuration[\s\S]*?if \[\[ ! -f \.codeql-config\.yml \|\| -L \.codeql-config\.yml \]\]/,
    "prepared configuration must be verified as a regular file",
  );
  assert.match(
    analyzePart,
    /config-file:\s*\.codeql-config\.yml/,
    "GitHub analysis must use the prepared trusted configuration within the workspace",
  );
  assert.match(
    read(".github/codeql/codeql-config.yml"),
    /paths-ignore:\s*\n\s*-\s*preview\/index\.html\b/,
    "the generated preview must be excluded from GitHub analysis",
  );
  const analyzeStep =
    analyzePart.split("github/codeql-action/analyze")[1] || "";
  assert.match(
    analyzeStep,
    /with:[\s\S]*?\bupload:\s*never\b/,
    "analysis must not publish SARIF to code scanning",
  );
  assert.match(
    analyzeStep,
    /with:[\s\S]*?\bupload-database:\s*false\b/,
    "analysis must not upload the database",
  );
  assert.match(analyzeStep, /with:[\s\S]*?\boutput:\s*codeql-results\b/);
  assert.doesNotMatch(
    workflow,
    /security-events:\s*write/,
    "no job may request code-scanning upload permission",
  );
  assert.match(
    analyzePart,
    /actions\/upload-artifact@[0-9a-f]{40}/,
    "upload-artifact must be pinned to a full SHA",
  );
  assert.match(gatePart, /needs:\s*analyze/);
  assert.match(
    gatePart,
    /if:\s*\$\{\{\s*always\(\)\s*\}\}/,
    "gate must run even when analyze fails",
  );
  assert.match(
    gatePart,
    /needs\.analyze\.result != 'success'[\s\S]*?exit 1/,
    "gate must fail when analyze did not succeed",
  );
  assert.match(
    gatePart,
    /ref:\s*\$\{\{\s*github\.event\.pull_request\.base\.sha \|\| github\.sha\s*\}\}/,
    "gate policy and baseline must come from the base commit on pull requests",
  );
  assert.match(
    gatePart,
    /actions\/download-artifact@[0-9a-f]{40}/,
    "download-artifact must be pinned to a full SHA",
  );
  assert.match(
    gatePart,
    /node scripts\/codeql\/codeql-sarif-gate\.mjs codeql-results/,
  );
  assert.doesNotMatch(
    gatePart,
    /codeql:local|codeql-action\/init/,
    "the gate job must not depend on a CodeQL CLI on PATH",
  );
  assert.equal(
    pkg.scripts["codeql:sarif-gate"],
    "node scripts/codeql/codeql-sarif-gate.mjs",
  );
});

test("CodeQL workflow runs the gate from either base-commit layout", () => {
  const workflow = read(".github/workflows/codeql.yml");
  const command = workflow.match(
    /- name: Fail on unreviewed CodeQL security findings\n\s+run: \|\n((?: {10}.+\n)+)/,
  )?.[1];
  assert.ok(command, "workflow must select the gate from the checked-out base");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-codeql-layout-"));
  const run = () =>
    spawnSync("sh", ["-c", command], { cwd: dir, encoding: "utf8" });
  try {
    fs.mkdirSync(path.join(dir, "scripts", "codeql"), { recursive: true });
    const gate = (layout) =>
      `if (process.argv[2] !== "codeql-results") process.exit(1); console.log("${layout}");\n`;
    const legacy = path.join(dir, "scripts/codeql-sarif-gate.mjs");
    const current = path.join(dir, "scripts/codeql/codeql-sarif-gate.mjs");
    fs.writeFileSync(legacy, gate("legacy"));
    let result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /legacy/);
    fs.writeFileSync(current, gate("current"));
    result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /current/);
    fs.rmSync(legacy);
    fs.rmSync(current);
    assert.notEqual(run().status, 0, "missing base policy must fail closed");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SARIF gate fails on an unreviewed finding and passes on an approved fingerprint", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-sarif-"));
  const gate = path.join(root, "scripts/codeql/codeql-sarif-gate.mjs");
  const sarif = (ruleId, fingerprint) =>
    JSON.stringify({
      runs: [
        {
          results: [
            {
              ruleId,
              level: "warning",
              partialFingerprints: fingerprint
                ? { primaryLocationLineHash: fingerprint }
                : {},
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: { uri: "src/portal/client.js" },
                    region: { startLine: 90 },
                  },
                },
              ],
            },
          ],
        },
      ],
    });
  const run = (name, content) => {
    const d = path.join(dir, name);
    fs.mkdirSync(d, { recursive: true });
    if (content !== undefined)
      fs.writeFileSync(path.join(d, "javascript.sarif"), content);
    return spawnSync(process.execPath, [gate, d], { encoding: "utf8" });
  };
  try {
    const ok = run("ok", sarif("js/xss-through-dom", "b74f27904b7cfec6:1"));
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(
      ok.stdout,
      /1 finding\(s\), all match documented false-positive approvals/,
    );
    const bad = run("bad", sarif("js/new-finding", "aaaaaaaaaaaaaaaa:1"));
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /1 unreviewed CodeQL security finding/);
    const changed = run(
      "changed",
      sarif("js/xss-through-dom", "aaaaaaaaaaaaaaaa:1"),
    );
    assert.notEqual(changed.status, 0);
    assert.match(changed.stderr, /1 unreviewed CodeQL security finding/);
    const noHash = run("nohash", sarif("js/xss-through-dom", ""));
    assert.notEqual(noHash.status, 0);
    assert.match(noHash.stderr, /lacks a stable line fingerprint/);
    const empty = run("empty");
    assert.notEqual(empty.status, 0);
    assert.match(empty.stderr, /No SARIF files found/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("workflow runner reproduces the CI steps and pinned OpenSpec version", () => {
  const script = read("scripts/ci-workflow-local.mjs");
  const workflow = read(".github/workflows/ci.yml");
  assert.equal(
    pkg.scripts["ci:workflow"],
    "node scripts/ci-workflow-local.mjs",
  );
  assert.match(
    workflow,
    new RegExp(`@fission-ai/openspec@${escape(OPENSPEC_VERSION)}`),
  );
  for (const step of [
    /\[\s*["']run["']\s*,\s*["']check["']\s*,?\s*\]/,
    /\[\s*["']run["']\s*,\s*["']scan:secrets["']\s*,?\s*\]/,
    /\[\s*["']audit["']\s*,\s*["']--audit-level=high["']\s*,?\s*\]/,
    /["']show["']\s*,\s*["']--check["']\s*,\s*["']--format=["']/,
    /OPENSPEC_VERSION/,
  ]) {
    assert.match(script, step, `workflow runner must include ${step}`);
  }
  assert.doesNotMatch(
    script,
    /process\.exit\(/,
    "failure paths must throw so the finally block removes the temp checkout",
  );
});

test("whitespace gate fails on a trailing blank in a worker or test file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-ws-"));
  const gitEnv = isolatedGitEnv();
  const git = (args) =>
    spawnSync("git", args, { cwd: dir, encoding: "utf8", env: gitEnv });
  try {
    assert.equal(git(["init", "-q"]).status, 0);
    fs.mkdirSync(path.join(dir, "tests"));
    fs.mkdirSync(path.join(dir, "workers"));
    fs.writeFileSync(path.join(dir, "workers/a.mjs"), "export const a = 1;\n");
    fs.writeFileSync(
      path.join(dir, "tests/a.test.mjs"),
      "export const b = 2;\n",
    );
    assert.equal(git(["add", "."]).status, 0);
    assert.equal(
      git([
        "-c",
        "user.name=T",
        "-c",
        "user.email=t@example.test",
        "commit",
        "-m",
        "init",
        "--no-verify",
      ]).status,
      0,
    );
    assert.equal(
      git(["show", "--check", "--format=", "HEAD", "--", ...WHITESPACE_PATHS])
        .status,
      0,
      "clean files pass",
    );
    fs.writeFileSync(
      path.join(dir, "tests/a.test.mjs"),
      "export const b = 2; \n",
    );
    assert.equal(git(["add", "."]).status, 0);
    assert.equal(
      git([
        "-c",
        "user.name=T",
        "-c",
        "user.email=t@example.test",
        "commit",
        "-m",
        "ws",
        "--no-verify",
      ]).status,
      0,
    );
    assert.notEqual(
      git(["show", "--check", "--format=", "HEAD", "--", ...WHITESPACE_PATHS])
        .status,
      0,
      "trailing whitespace in tests/ must fail",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
