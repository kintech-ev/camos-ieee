import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OPENGREP_VERSION } from "./gate-config.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const rules = path.join(root, "scripts", "opengrep-rules.yml");

const version = spawnSync("opengrep", ["--version"], { encoding: "utf8" });
if (version.error || version.status !== 0) {
  console.error(
    `OpenGrep is required for the security gate. Install opengrep ${OPENGREP_VERSION} and ensure it is on PATH.`,
  );
  process.exit(1);
}
const installed = version.stdout.match(/\d+\.\d+\.\d+/)?.[0];
if (installed !== OPENGREP_VERSION) {
  console.error(
    `OpenGrep ${OPENGREP_VERSION} is required; found ${installed ?? "an unrecognized version"}. A different engine can change rule semantics, so the gate fails closed.`,
  );
  process.exit(1);
}

const args = [
  "scan",
  "--config",
  rules,
  "--error",
  "--no-rewrite-rule-ids",
  "--use-git-ignore",
  "--exclude=node_modules",
  "--exclude=dist",
  "--exclude=auth-dist",
  "--exclude=admin-dist",
  "--exclude=.git",
  "--exclude=.agents",
  "--exclude=preview",
  "--exclude=screenshots",
  "--exclude=scripts/opengrep-rules.yml",
];

if (process.env.OPENGREP_SARIF) {
  args.push("--sarif", `--output=${process.env.OPENGREP_SARIF}`);
}

args.push(".");

const result = spawnSync("opengrep", args, { cwd: root, stdio: "inherit" });
if (result.error) {
  console.error(`Unable to run OpenGrep: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
