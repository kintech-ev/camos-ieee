import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export const BASELINE_PATH = ".security/codeql-approved-false-positives.json";

export function collectFindings(runs) {
  const findings = new Map();
  for (const runData of runs) {
    for (const result of runData.results || []) {
      if (!result.ruleId) throw new Error("CodeQL result has no rule ID");
      const loc = result.locations?.[0]?.physicalLocation || {};
      const uri = loc.artifactLocation?.uri || "unknown";
      const line = loc.region?.startLine || "?";
      const fingerprint =
        result.partialFingerprints?.primaryLocationLineHash || "";
      if (!fingerprint) {
        throw new Error(
          `CodeQL result lacks a stable line fingerprint (${result.ruleId} ${uri}:${line}); cannot safely baseline it.`,
        );
      }
      const key = `${result.ruleId}|${uri}|${fingerprint}`;
      if (!findings.has(key)) {
        findings.set(key, {
          ruleId: result.ruleId,
          uri,
          line,
          fingerprint,
          level: result.level || "warning",
        });
      }
    }
  }
  return findings;
}

export async function readBaseline(root) {
  const baselinePath = path.join(root, BASELINE_PATH);
  try {
    const parsed = JSON.parse(await readFile(baselinePath, "utf8"));
    if (!Array.isArray(parsed.findings))
      throw new Error("findings must be an array");
    return parsed.findings;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw new Error(`Invalid CodeQL baseline: ${error.message}`);
  }
}

function approvedKeys(baseline) {
  return new Set(
    baseline
      .filter(
        (x) =>
          x.rationale &&
          x.reviewer === "security-engineer" &&
          x.fingerprint &&
          x.uri,
      )
      .map((x) => `${x.ruleId}|${x.uri}|${x.fingerprint}`),
  );
}

export function auditFindings(findings, baseline, log = console) {
  const allowed = approvedKeys(baseline);
  const unreviewed = [...findings.values()].filter(
    (x) => !allowed.has(`${x.ruleId}|${x.uri}|${x.fingerprint}`),
  );
  for (const x of findings.values()) {
    log.error(
      `CodeQL ${x.ruleId}: ${x.uri}:${x.line} (${x.level}, fingerprint ${x.fingerprint})`,
    );
  }
  for (const x of baseline) {
    if (!findings.has(`${x.ruleId}|${x.uri}|${x.fingerprint}`)) {
      log.error(
        `CodeQL baseline entry no longer matches a finding: ${x.ruleId} ${x.uri}`,
      );
    }
  }
  return unreviewed;
}

export async function readSarifDirectory(dir) {
  const files = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith(".sarif")) files.push(full);
    }
  }
  await walk(dir);
  if (files.length === 0) throw new Error(`No SARIF files found under ${dir}`);
  const runs = [];
  for (const file of files.sort()) {
    const data = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(data.runs) || data.runs.length === 0) {
      throw new Error(
        `Invalid or empty CodeQL SARIF: no runs in ${path.basename(file)}`,
      );
    }
    runs.push(...data.runs);
  }
  return runs;
}
