import { statSync } from "node:fs";
import { publicDir } from "astro:config/server";
import { authorResources } from "./content";
import { withBase } from "./paths";

/** @returns {string | undefined} */
export function getAuthorTemplateUrl() {
  const path = authorResources.latexTemplatePath;
  const file = statSync(new URL(`.${path}`, publicDir), {
    throwIfNoEntry: false,
  });

  if (file?.isFile() && file.size > 0) return withBase(path);
}
