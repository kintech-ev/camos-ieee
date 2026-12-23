## Why

Organization currently separates scientific and operational leadership, making the complete hierarchy harder to scan. The approved appointments require a cross-area chair, a Cross-Co-Chair in Cybersecurity, regional publicity and South Asia liaison roles, and TPC membership. The local organizing chair's name also needs the institutionally confirmed Croatian diacritic.

## What Changes

- Combine the leadership and operational tables under `Scientific, Administrative and Operational Roles`, with Role and Person columns.
- Include each scientific area in its leadership role label, retaining the approved shared area data for other consumers.
- Present General Chairs, General Co-Chairs, the Cross-Chair and then operational roles, using the approved roster in `src/content.ts`.
- Add Jaqueline Damacena Duarte as Cross-Co-Chair in Cybersecurity immediately after Olga Torstensson, include both cross-area roles in the Organization renderer, and keep Jaqueline out of the TPC.
- Correct Tomislav Matic to Tomislav Matić in the Local Organizing Chairs roster and the Venue & Registration prose, preserving the existing role and wording.
- Retain Dr. Alfin Hikmaturokhman as Liaison Chair for South Asia and add Dr. Sane Yu as Co-Liaison Chair for South Asia immediately after him, without adding Sane to the TPC.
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

The public `/organization` and `/venue-registration` routes and their shared content data change. Home continues to show only the existing General Chairs. The TPC roster, institutional logos, deployment and other routes remain unchanged.
