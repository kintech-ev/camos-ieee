import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};
const isolatedGitEnv = () => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
  env.GIT_CONFIG_GLOBAL = "/dev/null";
  env.GIT_CONFIG_NOSYSTEM = "1";
  return env;
};
const run = (args, cwd, env = process.env) =>
  spawnSync(process.execPath, args, { cwd, encoding: "utf8", env });

function contentSandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-content-"));
  copy(
    path.join(root, "scripts/check-content.mjs"),
    path.join(dir, "scripts/check-content.mjs"),
  );
  copy(path.join(root, "src/content.ts"), path.join(dir, "src/content.ts"));
  copy(
    path.join(root, "src/content-strings.ts"),
    path.join(dir, "src/content-strings.ts"),
  );
  for (const folder of ["pages", "components"]) {
    for (const name of fs
      .readdirSync(path.join(root, "src", folder))
      .filter((n) => n.endsWith(".astro"))) {
      copy(
        path.join(root, "src", folder, name),
        path.join(dir, "src", folder, name),
      );
    }
  }
  return dir;
}

function replaceOnce(source, pattern, replacement) {
  const updated = source.replace(pattern, replacement);
  assert.notEqual(updated, source, "fixture mutation must change the source");
  return updated;
}

test("content guard accepts quoted and whitespace-formatted exact values", () => {
  const dir = contentSandbox();
  try {
    const contentFile = path.join(dir, "src/content-strings.ts");
    const route = path.join(dir, "src/pages/kintech.astro");
    const content = fs.readFileSync(contentFile, "utf8");
    const original = fs.readFileSync(route, "utf8");
    for (const quote of ["'", '"']) {
      fs.writeFileSync(
        contentFile,
        replaceOnce(
          content,
          /statusLabel:\s*(['"])Registration not open\1/,
          `statusLabel :\n  ${quote}Registration not open${quote}`,
        ),
      );
      let formatted = replaceOnce(
        original,
        /const target = (['"])https:\/\/www\.kintech-ev\.de\/\1;/,
        `  const  target =\n  ${quote}https://www.kintech-ev.de/${quote};`,
      );
      formatted = replaceOnce(formatted, "href={target}", "href = { target }");
      formatted = replaceOnce(
        formatted,
        "content={`0; url=${target}`}",
        "content = { `0; url=${target}` }",
      );
      fs.writeFileSync(route, formatted);
      const result = run(["scripts/check-content.mjs"], dir);
      assert.equal(result.status, 0, result.stderr);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("content guard rejects changed or missing registration status", () => {
  const dir = contentSandbox();
  try {
    const contentFile = path.join(dir, "src/content-strings.ts");
    const original = fs.readFileSync(contentFile, "utf8");
    for (const replacement of [
      'statusLabel: "Registration open"',
      'statusLabel: "Registration not open yet"',
      'statusLabel: "Registration not open" + " yet"',
      'otherLabel: "Registration not open"',
    ]) {
      fs.writeFileSync(
        contentFile,
        replaceOnce(
          original,
          /statusLabel:\s*(['"])Registration not open\1/,
          replacement,
        ),
      );
      const result = run(["scripts/check-content.mjs"], dir);
      assert.notEqual(result.status, 0, replacement);
      assert.match(result.stderr, /registration status must remain "not open"/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("content guard rejects a literal conference fact in a template", () => {
  const dir = contentSandbox();
  try {
    assert.equal(
      run(["scripts/check-content.mjs"], dir).status,
      0,
      "baseline content copy passes",
    );
    const page = path.join(dir, "src/pages/index.astro");
    fs.writeFileSync(
      page,
      fs.readFileSync(page, "utf8") + "\n<p>Hybrid attendance in Split</p>\n",
    );
    const result = run(["scripts/check-content.mjs"], dir);
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      /conference fact repeated in src\/pages\/index\.astro: Hybrid/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("content guard rejects an altered or duplicated KINTECH redirect target", () => {
  const dir = contentSandbox();
  try {
    const route = path.join(dir, "src/pages/kintech.astro");
    const original = fs.readFileSync(route, "utf8");
    fs.writeFileSync(
      route,
      replaceOnce(
        original,
        /const target = (['"])https:\/\/www\.kintech-ev\.de\/\1;/,
        'const target = "https://www.kintech-ev.de.evil.test/";',
      ),
    );
    const altered = run(["scripts/check-content.mjs"], dir);
    assert.notEqual(altered.status, 0);
    assert.match(
      altered.stderr,
      /\/kintech redirect target must be exactly https:\/\/www\.kintech-ev\.de\//,
    );
    fs.writeFileSync(
      route,
      replaceOnce(original, "href={target}", 'href="https://evil.test/"'),
    );
    const second = run(["scripts/check-content.mjs"], dir);
    assert.notEqual(second.status, 0);
    assert.match(
      second.stderr,
      /refresh and link must both route through the target constant/,
    );
    fs.writeFileSync(
      route,
      replaceOnce(
        original,
        "content={`0; url=${target}`}",
        'content="0; url=/other"',
      ),
    );
    const refresh = run(["scripts/check-content.mjs"], dir);
    assert.notEqual(refresh.status, 0);
    assert.match(
      refresh.stderr,
      /refresh and link must both route through the target constant/,
    );
    fs.writeFileSync(
      route,
      original + "\n<!-- https://evil.test/redirect -->\n",
    );
    const duplicate = run(["scripts/check-content.mjs"], dir);
    assert.notEqual(duplicate.status, 0);
    assert.match(duplicate.stderr, /second destination URL/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("secret scan rejects a committed fake credential without printing it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "camos-secrets-"));
  const gitEnv = isolatedGitEnv();
  const token = "gh" + "p_" + "A".repeat(36);
  try {
    copy(
      path.join(root, "scripts/check-secrets.mjs"),
      path.join(dir, "scripts/check-secrets.mjs"),
    );
    const git = (args) =>
      spawnSync("git", args, { cwd: dir, encoding: "utf8", env: gitEnv });
    assert.equal(git(["init", "-q"]).status, 0);
    fs.writeFileSync(path.join(dir, "notes.txt"), "clean\n");
    assert.equal(git(["add", "notes.txt"]).status, 0);
    assert.equal(
      run(["scripts/check-secrets.mjs"], dir, gitEnv).status,
      0,
      "clean repository passes",
    );
    fs.writeFileSync(path.join(dir, "leak.txt"), "token: " + token + "\n");
    assert.equal(git(["add", "leak.txt"]).status, 0);
    const result = run(["scripts/check-secrets.mjs"], dir, gitEnv);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /leak\.txt:1 \[GitHub token\]/);
    assert.ok(
      !result.stderr.includes(token),
      "matched credential must not be echoed",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
