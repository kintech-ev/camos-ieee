import { execFileSync } from "node:child_process";
import fs from "node:fs";

// Patterns are assembled from fragments so this file never matches itself.
const patterns = [
  ["GitHub token", new RegExp("gh" + "[pousr]_[A-Za-z0-9]{30,}")],
  [
    "GitHub fine-grained token",
    new RegExp("github" + "_pat_[A-Za-z0-9_]{20,}"),
  ],
  [
    "API key",
    new RegExp("(?<![A-Za-z0-9])sk" + "-(?:proj-|ant-)?[A-Za-z0-9]{20,}"),
  ],
  ["Resend API key", new RegExp("(?<![A-Za-z0-9])re" + "_[A-Za-z0-9]{20,}")],
  ["Stripe live key", new RegExp("sk" + "_live_[A-Za-z0-9]{20,}")],
  ["AWS access key", new RegExp("AK" + "IA[0-9A-Z]{16}")],
  ["Cloudflare token", new RegExp("CF" + "_API_TOKEN\\s*[:=]")],
  ["Private key block", new RegExp("-----BEGIN " + "[A-Z ]*PRIVATE KEY-----")],
  [
    "JSON Web Token",
    new RegExp("ey" + "J[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\."),
  ],
];

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);

const findings = [];
for (const file of tracked) {
  let buffer;
  try {
    buffer = fs.readFileSync(file);
  } catch {
    continue;
  }
  if (buffer.includes(0)) continue; // binary
  const lines = buffer.toString("utf8").split("\n");
  lines.forEach((line, index) => {
    for (const [label, pattern] of patterns) {
      if (pattern.test(line)) {
        // Never print the matched value: the workflow log is public.
        findings.push(`${file}:${index + 1} [${label}]`);
        break;
      }
    }
  });
}

if (findings.length) {
  console.error(
    `Secret scan failed: ${findings.length} potential credential(s) in tracked files.`,
  );
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}

console.log(`Secret scan passed (${tracked.length} tracked files).`);
