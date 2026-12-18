## Why

`/venue-registration` and `/registration-preview` both presented registration categories, fees, dates and guidance, which duplicated content and diverged in formatting and copy. The public route is the production registration landing; the prototype route exists only for synthetic participant and staff flows.

## What changes

Make `/venue-registration` the single public registration landing: category descriptions, registration guidance and the payment/cancellation notice move to the canonical content module and render on the public route. Reduce `/registration-preview` to a local-only prototype entry that does not repeat the landing content and links back to `/venue-registration`. Align preview fee formatting with the canonical formatter. Update preview documentation, workflow assertions and the OpenSpec delta.

## Scope

Affects the public `/venue-registration` route, the development-only `/registration-preview` entry and `docs/PORTAL-PREVIEW.md` / `README.md`. No production deployment, no new public route, no new conference facts, no real authentication, payment or EasyChair integration.
