# Design

## Context

The public routes share a header and footer. The Home and Call for Papers pages already read the same publication statement from the conference content module.

## Goals

- Apply the approved copy once at its source and retain the existing page and navigation patterns.
- Include all six approved original logos in the production build.
- Keep the local release gate consistent on Windows and Linux.

## Decisions

- Store the six authorized original logo files in `public/assets/` and verify that their hashes match the source files. Render the section in development and in the static build.
- Use the existing section, typography, spacing and color styles. Size the responsive grid from the authorized list and preserve the images' proportions.
- Put the email in the shared utility bar. Give the Review and publication heading a fragment target and use the existing base-path helper in the shared footer and for the ZIP.
- Keep the original ZIP in Downloads intact. Kevin authorized removing only the generated `.synctex.gz` from the public copy. Verify that the five remaining entries match the original by SHA-256. Use one availability check against Astro's configured public directory for both the Home announcement and CFP download link. Keep the two existing updates after the new IEEE items. Convert the guard's file URL with Node's `fileURLToPath()` and normalize skip paths the same way as scanned paths.
