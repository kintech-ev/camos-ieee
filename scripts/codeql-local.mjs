#!/usr/bin/env node
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = process.cwd();
const tmp = await mkdtemp(path.join(os.tmpdir(), 'camos-codeql-'));
const cli = process.env.CODEQL_BIN || 'codeql';
const run = (args) => {
  const r = spawnSync(cli, args, { cwd: root, stdio: 'inherit' });
  if (r.error) throw new Error(`${cli}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cli} ${args.join(' ')} exited ${r.status}`);
};
try {
  for (const lang of ['javascript-typescript']) {
    const db = path.join(tmp, `db-${lang}`);
    const sarif = path.join(tmp, `${lang}.sarif`);
    run(['database','create',db,`--language=${lang}`,`--source-root=${root}`]);
    run(['database','analyze',db,'codeql/javascript-queries:security-extended','--format=sarif-latest',`--output=${sarif}`]);
    const data = JSON.parse(await readFile(sarif,'utf8'));
    const rulesById = new Map();
    for (const runData of data.runs || []) for (const rule of runData.tool?.driver?.rules || []) rulesById.set(rule.id,rule);
    if (!Array.isArray(data.runs) || data.runs.length === 0) throw new Error('Invalid or empty CodeQL SARIF: no runs');
    const findings=[];
    for (const runData of data.runs || []) for (const result of runData.results || []) {
      const rule=rulesById.get(result.ruleId)||{};
      const props=rule.properties||{};
      const tags=(props.tags||[]).map(String).map(x=>x.toLowerCase());
      // security-extended is a security suite: treat every result as requiring review.
      if (!result.ruleId) throw new Error('CodeQL result has no rule ID');
      const loc=result.locations?.[0]?.physicalLocation||{};
      const uri=loc.artifactLocation?.uri||'unknown';
      const line=loc.region?.startLine||'?';
      const fp=result.partialFingerprints?.primaryLocationLineHash||'';
      if (!fp) throw new Error(`CodeQL result lacks a stable line fingerprint (${result.ruleId} ${uri}:${line}); cannot safely baseline it.`);
      findings.push({ruleId:result.ruleId,uri,line,fingerprint:fp,level:result.level||'warning'});
      console.error(`CodeQL ${result.ruleId}: ${uri}:${line} (${result.level||'warning'})`);
    }
    if (findings.length) {
      const baselinePath=path.join(root,'.security/codeql-approved-false-positives.json');
      let baseline=[];
      try { const parsed=JSON.parse(await readFile(baselinePath,'utf8')); if (!Array.isArray(parsed.findings)) throw new Error('findings must be an array'); baseline=parsed.findings; } catch (error) { if (error.code !== 'ENOENT') throw new Error(`Invalid CodeQL baseline: ${error.message}`); }
      const allowed=new Set(baseline.filter(x=>x.rationale&&x.reviewer==='security-engineer'&&x.fingerprint&&x.uri).map(x=>`${x.ruleId}|${x.uri}|${x.fingerprint}`));
      const unreviewed=findings.filter(x=>!allowed.has(`${x.ruleId}|${x.uri}|${x.fingerprint}`));
      if (unreviewed.length) throw new Error(`${unreviewed.length} unreviewed CodeQL security finding(s); security subagent must validate before commit.`);
      console.log(`CodeQL: ${findings.length} finding(s), all match documented false-positive approvals.`);
    } else console.log('CodeQL security-extended: no security findings.');
  }
} finally { await rm(tmp,{recursive:true,force:true}); }
