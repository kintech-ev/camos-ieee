import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const contentFiles = [
  new URL("../src/content.ts", import.meta.url),
  new URL("../src/content-strings.ts", import.meta.url),
];
const content = contentFiles
  .map((file) => fs.readFileSync(file, "utf8"))
  .join("\n");

const forbiddenInContent = [
  "7–11 June 2027",
  // Superseded registration deadlines from the earlier proposal.
  "2027-06-02",
  "2027-08-15",
  "2027-08-31",
  "Dubrovnik",
  "Zadar",
  "Singapore",
];

// Conference facts live in the content module. Templates that repeat them drift
// silently, so the guard scans every page and component except the redirect
// interstitial, which is not conference content.
const templateDirs = ["src/pages", "src/components"];
const skippedTemplates = new Set([path.join("src", "pages", "kintech.astro")]);
const forbiddenInTemplates = [
  "Split",
  "Croatia",
  "2–6 August 2027",
  "2 to 6 August 2027",
  "Hybrid",
  "KINTECH",
  "Super Early Bird",
  "Regular Registration",
  "Rate to be announced",
  "Three planned registration tiers",
  "Full student registration",
  "https://www.kintech-ev.de/",
  "https://easychair.org/cfp/camos2027",
  "https://www.ieee.org/conferences/publishing/templates.html",
];
const literalDate =
  /(\d{1,2})\s*(?:–|-|to)\s*(\d{1,2})\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}/;
// Prices are formatted from integer minor units in the content module. A euro
// amount written in a template is a second source that will drift.
const literalPrice = /€\s?\d/;

const templateFiles = templateDirs.flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith(".astro"))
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

for (const required of [
  "2–6 August 2027",
  "Split",
  "Rolling review",
  "KINTECH",
]) {
  if (!content.includes(required))
    fail(`required conference fact missing: ${required}`);
}

// Fees are a commercial commitment: a silent edit must fail the gate. The guard
// reads the exported matrix rather than the rendered page, so reordering or
// reformatting the module is fine but any changed amount is not.
const approvedFeeMatrix = [
  40000, 45000, 56000, 60000, 40000, 45000, 56000, 60000, 40000, 45000, 56000,
  60000, 20000, 23000, 28500, 32500, 20000, 22500, 28000, 30000,
];
const feeMatrixBlock = content.match(
  /export const registrationCategories = \[([\s\S]*?)\n\] as const;/,
);
const extractedFees = [
  ...(feeMatrixBlock?.[1] ?? "").matchAll(
    /\b(?:superEarlyBird|earlyBird|late|onSite): (\d+)/g,
  ),
].map((match) => Number(match[1]));
if (JSON.stringify(extractedFees) !== JSON.stringify(approvedFeeMatrix)) {
  fail(`registration fee matrix drift: [${extractedFees.join(", ")}]`);
}

// Cross-check the stated pricing principles against the catalogue: online must
// be half of the full fee, the cap 600, and the super-early online price 200.
const fullFees = extractedFees.slice(0, 4);
const onlineFees = extractedFees.slice(16, 20);
if (!fullFees.every((fee, index) => onlineFees[index] * 2 === fee)) {
  fail(
    `online fees must be half the full registration fee: [${onlineFees.join(", ")}] vs [${fullFees.join(", ")}]`,
  );
}
if (Math.max(...extractedFees) !== 60000)
  fail("maximum registration fee must remain EUR 600");
if (onlineFees[0] !== 20000)
  fail("super early bird online fee must remain EUR 200");

// Proposed periods and the disclosures that qualify them.
for (const date of ["2027-03-15", "2027-05-10", "2027-08-01"]) {
  if (!content.includes(date))
    fail(`proposed registration deadline missing: ${date}`);
}
for (const token of [
  "subject to organizing committee approval",
  "subject to sponsorship approval",
  "Ukrainian researchers who are first authors",
  "not verified or collected",
]) {
  if (!content.includes(token))
    fail(`required registration disclosure missing: ${token}`);
}
if (
  !/\bstatusLabel\s*:\s*(['"])Registration not open\1(?=\s*[,}])/.test(content)
) {
  fail(
    'registration status must remain "not open" until payment integration is approved',
  );
}
if (content.includes("registrationTiers"))
  fail("obsolete registrationTiers export remains");
if (content.includes("rates and venue details"))
  fail("homepage must not contradict the listed fees");

for (const file of templateFiles) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  for (const token of forbiddenInTemplates) {
    if (source.includes(token))
      fail(`conference fact repeated in ${file}: ${token}`);
  }
  const date = source.match(literalDate);
  if (date && source.includes(date[0]))
    fail(`literal conference date in ${file}: ${date[0]}`);
  if (literalPrice.test(source))
    fail(`registration price hardcoded in ${file}; use formatFee from content`);
}

const kintechRoute = new URL("../src/pages/kintech.astro", import.meta.url);
const kintechFile = fs.existsSync(kintechRoute)
  ? fs.readFileSync(kintechRoute, "utf8")
  : "";
const kintechTarget = kintechFile.match(
  /^[ \t]*const\s+target\s*=\s*(['"])([^'"\r\n]+)\1\s*;[ \t]*$/m,
)?.[2];
const kintechUrls = kintechFile.match(/https?:\/\/[^\s"'`)]+/g) ?? [];
if (kintechTarget !== "https://www.kintech-ev.de/") {
  fail(
    `/kintech redirect target must be exactly https://www.kintech-ev.de/, found ${kintechTarget ?? "no target constant"}.`,
  );
}
if (
  !/\bcontent\s*=\s*\{\s*`0; url=\$\{target\}`\s*\}/.test(kintechFile) ||
  !/\bhref\s*=\s*\{\s*target\s*\}/.test(kintechFile)
) {
  fail(
    "/kintech refresh and link must both route through the target constant.",
  );
}
for (const url of kintechUrls) {
  if (url !== kintechTarget)
    fail(`/kintech page contains a second destination URL: ${url}`);
}

if (failed) process.exit(1);
console.log(
  `Content check passed (${templateFiles.length} templates scanned).`,
);
