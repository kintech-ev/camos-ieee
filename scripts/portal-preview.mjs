import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { model, shell } from "../src/portal/preview.mjs";
const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const assets = (name) =>
  "data:image/" +
  (name.endsWith(".png") ? "png" : "webp") +
  ";base64," +
  readFileSync(new URL("public/assets/" + name, root)).toString("base64");
const client = read("src/portal/client.js").replace(
  /<\/script/gi,
  "<\\/script",
);
const hash = createHash("sha256").update(client).digest("base64");
const policy =
  "default-src 'none'; script-src 'sha256-" +
  hash +
  "'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'";
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="' +
  policy +
  '"><title>CAMoS 2027 — Registration design preview</title><style>' +
  read("src/styles.css") +
  "</style></head><body>" +
  shell(model(assets)) +
  "<script>" +
  client +
  "</script></body></html>";
mkdirSync(new URL("preview/", root), { recursive: true });
writeFileSync(new URL("preview/index.html", root), html);
console.log("Open preview/index.html in your browser (offline).");
