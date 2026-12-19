#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  auditFindings,
  collectFindings,
  readBaseline,
  readSarifDirectory,
} from "./codeql-findings.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const dir = process.argv[2];
if (!dir) {
  console.error(
    "usage: node scripts/codeql/codeql-sarif-gate.mjs <sarif-directory>",
  );
  process.exit(2);
}

const findings = collectFindings(await readSarifDirectory(path.resolve(dir)));
const baseline = await readBaseline(root);
const unreviewed = auditFindings(findings, baseline);
if (unreviewed.length) {
  console.error(
    `${unreviewed.length} unreviewed CodeQL security finding(s); security-engineer review is required before commit.`,
  );
  process.exit(1);
}
if (findings.size)
  console.log(
    `CodeQL: ${findings.size} finding(s), all match documented false-positive approvals.`,
  );
else console.log("CodeQL security-extended: no security findings.");
