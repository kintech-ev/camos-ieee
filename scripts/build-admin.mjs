import { mkdirSync, copyFileSync } from "node:fs";
const root = new URL("../", import.meta.url),
  out = new URL("admin-dist/", root);
mkdirSync(out, { recursive: true });
for (const name of ["index.html", "admin.js", "admin.css"])
  copyFileSync(new URL("src/admin/" + name, root), new URL(name, out));
copyFileSync(
  new URL("public/assets/camos-footer.webp", root),
  new URL("logo.webp", out),
);
console.log(
  "Built restricted admin assets in admin-dist (not part of institutional build).",
);
