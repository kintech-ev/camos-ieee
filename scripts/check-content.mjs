import fs from 'node:fs';
import path from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const contentFiles = [
  new URL('../src/content.ts', import.meta.url),
  new URL('../src/content-strings.ts', import.meta.url),
];
const content = contentFiles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

const forbiddenInContent = [
  '7–11 June 2027',
  '15 March 2027',
  'Dubrovnik',
  'Zadar',
  'Singapore',
];

// Conference facts live in the content module. Templates that repeat them drift
// silently, so the guard scans every page and component except the redirect
// interstitial, which is not conference content.
const templateDirs = ['src/pages', 'src/components'];
const skippedTemplates = new Set(['src/pages/kintech.astro']);
const forbiddenInTemplates = ['Split', 'Croatia', '2–6 August 2027', '2 to 6 August 2027', 'Hybrid', 'KINTECH'];
const literalDate = /(\d{1,2})\s*(?:–|-|to)\s*(\d{1,2})\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}/;

const templateFiles = templateDirs.flatMap((dir) =>
  fs.readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith('.astro'))
    .map((name) => path.join(dir, name))
    .filter((file) => !skippedTemplates.has(file)),
);

let failed = false;
const fail = (message) => {
  console.error(`Content check failed: ${message}`);
  failed = true;
};

for (const token of forbiddenInContent) {
  if (content.includes(token)) fail(`stale or forbidden token found: ${token}`);
}

for (const required of ['2–6 August 2027', 'Split', 'Rolling review', 'KINTECH']) {
  if (!content.includes(required)) fail(`required conference fact missing: ${required}`);
}

for (const file of templateFiles) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  for (const token of forbiddenInTemplates) {
    if (source.includes(token)) fail(`conference fact repeated in ${file}: ${token}`);
  }
  const date = source.match(literalDate);
  if (date && source.includes(date[0])) fail(`literal conference date in ${file}: ${date[0]}`);
}

const kintechRoute = new URL('../src/pages/kintech.astro', import.meta.url);
const kintechFile = fs.existsSync(kintechRoute) ? fs.readFileSync(kintechRoute, 'utf8') : '';
if (!kintechFile.includes('https://www.kintech-ev.de/')) {
  fail('/kintech redirect target is missing or incorrect.');
}

if (failed) process.exit(1);
console.log(`Content check passed (${templateFiles.length} templates scanned).`);
