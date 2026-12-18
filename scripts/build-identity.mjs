import { mkdirSync, copyFileSync } from "node:fs";
const root = new URL("../", import.meta.url),
  out = new URL("auth-dist/", root);
mkdirSync(out, { recursive: true });
for (const name of [
  "index.html",
  "auth.js",
  "registration.js",
  "auth.css",
  "verify.html",
  "verify.js",
])
  copyFileSync(new URL("src/identity/" + name, root), new URL(name, out));
for (const [src, dest] of [
  ["camos-footer.webp", "logo.webp"],
  ["split-hero.webp", "photo.webp"],
])
  copyFileSync(new URL("public/assets/" + src, root), new URL(dest, out));
console.log(
  "Built staging identity assets in auth-dist (not part of the institutional build).",
);
