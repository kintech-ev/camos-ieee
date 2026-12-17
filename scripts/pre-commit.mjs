import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function run(command, args, { inherit = true } = {}) {
  return spawnSync(command, args, {
    cwd: root,
    stdio: inherit ? 'inherit' : 'pipe',
    encoding: 'utf8',
  });
}

function stagedFiles() {
  const result = run('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], { inherit: false });
  if (result.status !== 0 || !result.stdout) return [];
  return result.stdout.split('\0').filter(Boolean);
}

function have(command) {
  const result = run(command, ['--version'], { inherit: false });
  return !result.error && result.status === 0;
}

const staged = stagedFiles();
if (staged.length === 0) {
  process.exit(0);
}

let failed = false;

const whitespace = run('git', ['diff', '--cached', '--check']);
if (whitespace.status !== 0) {
  console.error('\nPre-commit: whitespace errors in staged changes (see above).');
  failed = true;
}

if (have('openspec')) {
  const spec = run('npm', ['run', 'spec:validate']);
  if (spec.status !== 0) {
    console.error('\nPre-commit: OpenSpec validation failed.');
    failed = true;
  }
} else {
  console.warn('Pre-commit: openspec CLI not found; skipping spec validation locally (CI enforces it). Install: npm i -g @fission-ai/openspec@2.1.0');
}

const secrets = run(process.execPath, ['scripts/check-secrets.mjs']);
if (secrets.status !== 0) {
  console.error('\nPre-commit: secret scan failed.');
  failed = true;
}

if (have('opengrep')) {
  const opengrep = run(process.execPath, ['scripts/scan-opengrep.mjs']);
  if (opengrep.status !== 0) {
    console.error('\nPre-commit: OpenGrep scan reported blocking findings.');
    failed = true;
  }
} else {
  console.warn('Pre-commit: opengrep not found; skipping local SAST (CI installs and enforces it).');
}

if (failed) {
  console.error('\nPre-commit gate failed. Fix the issues above, or run `git commit --no-verify` for an emergency local-only bypass (CI still runs the full gate).');
  process.exit(1);
}

console.log('Pre-commit checks passed.');
