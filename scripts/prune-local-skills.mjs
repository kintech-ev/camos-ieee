#!/usr/bin/env node
/** Remove only known irrelevant skill directories from the local, gitignored install. */
import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const remove = new Set([
  "agents-sdk",
  "artifacts",
  "banner-design",
  "brand",
  "cloudflare-one",
  "design",
  "design-system",
  "gateway-workers",
  "k2",
  "ui-styling",
  "workers-profiling",
]);
const apply = process.argv.includes("--apply");
const rootArg = process.argv.find((a) => a.startsWith("--root="));
const root = path.resolve(rootArg ? rootArg.slice(7) : ".agents/skills");
if (
  path.basename(root) !== "skills" ||
  path.basename(path.dirname(root)) !== ".agents"
) {
  console.error(`Refusing unexpected skills path: ${root}`);
  process.exit(2);
}
const rootStat = await lstat(root).catch(() => null);
if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) {
  console.error(`Expected a real .agents/skills directory: ${root}`);
  process.exit(2);
}
const entries = await readdir(root, { withFileTypes: true });
const selected = entries.filter((e) => remove.has(e.name));
console.log(
  `${apply ? "Removing" : "Would remove"} ${selected.length} skill directories:`,
);
for (const e of selected) console.log(`  ${e.name}`);
console.log(
  "Keeping all other and unknown skills, including OpenSpec, UI UX Pro Max, Opengrep, security-audit, Cloudflare, Workers, and Wrangler.",
);
if (apply) {
  for (const e of selected) {
    const target = path.join(root, e.name);
    const st = await lstat(target);
    if (st.isSymbolicLink() || !st.isDirectory())
      throw new Error(`Refusing non-directory/symlink: ${target}`);
    await rm(target, { recursive: true, force: false });
  }
  console.log(
    "Done. Source skills ZIP is not modified; reinstall removed skills from the approved source if needed.",
  );
} else {
  console.log(
    "Preview only. Re-run with --apply to delete these exact directories.",
  );
}
