# Design

## Context

The public routes share a header and footer. The Home and Call for Papers pages already read the same publication statement from the conference content module.

## Goals

- Apply the approved copy once at its source and retain the existing page and navigation patterns.
- Include all six existing approved logos and the approved FERIT logo in the production build.
- Keep the local release gate consistent on Windows and Linux.

## Decisions

- Keep the six existing authorized logo assets and add the compact FERIT variant from its official institutional logo sheet at `https://www.ferit.unios.hr/2021/dokumenti/172/ferit-logo-oblici%20(2).pdf`. Rasterize and crop the official artwork for web delivery without changing its colors or proportions. Link the FERIT image to `https://www.ferit.unios.hr/`; use the institution's official English name as its text alternative. Render all seven logos in development and in the static build.
- Use the existing section, typography, spacing and color styles. Size the responsive grid from the authorized list and preserve the images' proportions.
- Put the email in the shared utility bar. Give the Review and publication heading a fragment target and use the existing base-path helper in the shared footer and for the ZIP.
- Keep the original ZIP in Downloads intact. Kevin authorized removing only the generated `.synctex.gz` from the public copy. Verify that the five remaining entries match the original by SHA-256. Use one availability check against Astro's configured public directory for both the Home announcement and CFP download link. Keep the two existing updates after the new IEEE items. Convert the guard's file URL with Node's `fileURLToPath()` and normalize skip paths the same way as scanned paths.
