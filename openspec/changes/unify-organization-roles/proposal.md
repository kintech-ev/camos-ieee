## Why

Organization currently separates scientific and operational leadership, making the complete hierarchy harder to scan. The approved appointments require a cross-area chair and a regional publicity chair and TPC member.

## What Changes

- Combine the leadership and operational tables under `Scientific, Administrative and Operational Roles`, with Role, Person and Area columns.
- Present General Chairs, General Co-Chairs, the Cross-Chair and then operational roles, using the approved roster in `src/content.ts`.
- Add the approved appointments and retain the vacant general Publicity Chair.
- Keep the TPC in its independent, unnumbered Name table and add the approved member once.
- Preserve keyboard-accessible scrolling and readable text on narrow screens.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `camos-2027-site`: Update the Organization table structure, hierarchy and roster presentation.

## Impact

The public `/organization` route, its shared content data and scoped table styles change. Home continues to use the existing scientific leadership data. Conference facts, institutional logos, deployment and other routes remain unchanged.
