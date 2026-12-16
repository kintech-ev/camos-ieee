## Context

The Home page consumes scientific leadership data. Organization currently renders separate scientific and operational tables plus the TPC roster.

## Goals / Non-Goals

Keep the existing scientific data usable by Home while presenting a single ordered roles table. Leave other routes, conference facts and deployment unchanged.

## Decisions

Order scientific entries by role in the Organization view, then append operational entries. Build area-specific role labels for the table presentation while retaining the shared area data for Home and other consumers. Keep native table headers and the existing focusable wrapper. Use two columns with a 46% Role and 54% Person split on mobile, allow text to wrap, and remove the table's minimum width so the reviewed mobile view does not need horizontal scrolling. Restore automatic table sizing above the mobile breakpoint. Preserve the independent TPC and its existing styling.

## Risks / Trade-offs

Long role labels can increase row height on narrow screens. Verify wrapping and page width at 320 and 390 pixels while preserving the desktop layout.
