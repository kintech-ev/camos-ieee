## Context

The Home page consumes scientific leadership data. Organization currently renders separate scientific and operational tables plus the TPC roster.

## Goals / Non-Goals

Keep the existing scientific data usable by Home while presenting a single ordered roles table. Leave other routes, conference facts and deployment unchanged.

## Decisions

Order scientific entries by role in the Organization view, then append operational entries. Display an em dash for missing operational areas. Reuse the approved name across the regional role and TPC. Keep native table headers and the existing focusable scroll wrapper. Use a CSS inline-size container query on that wrapper to reveal the mobile scroll hint only when its width is below the table's minimum width. Set mobile-only column widths to 35% Role, 41% Person and 24% Area, giving names more room while retaining a readable Area column. Leave desktop table sizing and the independent TPC unchanged.

## Risks / Trade-offs

Three columns can require horizontal scrolling at narrow widths. Keep names wrappable and verify keyboard scrolling and page width at 320 and 390 pixels.
