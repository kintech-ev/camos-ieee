import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const hooksRel = ".githooks";
const hookPath = path.join(root, hooksRel, "pre-commit");

if (!fs.existsSync(hookPath)) {
  console.error(
    `pre-commit hook not found: ${path.join(hooksRel, "pre-commit")}`,
  );
  process.exit(1);
}

function git(args, allowFailure = false) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  } catch (error) {
    if (allowFailure) return "";
    throw error;
  }
}

const before = git(["config", "--get", "core.hooksPath"], true);
git(["config", "core.hooksPath", hooksRel]);
fs.chmodSync(hookPath, 0o755);
const after = git(["config", "--get", "core.hooksPath"], true);

if (before && before !== hooksRel) {
  console.log(`core.hooksPath updated: ${before} -> ${hooksRel}`);
} else {
  console.log(`core.hooksPath set to ${after || hooksRel}`);
}
console.log(
  "Tracked hooks enabled. To undo: git config --unset core.hooksPath",
);
