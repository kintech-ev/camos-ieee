## Why

Organization currently separates scientific and operational leadership, making the complete hierarchy harder to scan. The approved appointments require a cross-area chair and a regional publicity chair and TPC member.

## What Changes

- Combine the leadership and operational tables under `Scientific, Administrative and Operational Roles`, with Role and Person columns.
- Include each scientific area in its leadership role label, retaining the approved shared area data for other consumers.
- Present General Chairs, General Co-Chairs, the Cross-Chair and then operational roles, using the approved roster in `src/content.ts`.
- Remove Olga's Lecturer title, add the Women in Engineering Chair and Honorary Chairs, remove the vacant general Publicity Chair and the superseded TPC notice.
- Publish the confirmed Radisson Blu Resort & Spa, Split venue and address on Venue & Registration.
- Keep the TPC in its independent, unnumbered Name table and add the approved member once.
- Keep the two-column table readable on narrow screens without horizontal scrolling at the reviewed mobile widths.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `camos-2027-site`: Update the Organization table structure, hierarchy and roster presentation.

## Impact

The public `/organization` route, its shared content data and scoped table styles change. Home continues to use the existing scientific leadership data. Conference facts, institutional logos, deployment and other routes remain unchanged.
