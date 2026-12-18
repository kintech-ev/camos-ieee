## Why

The existing Venue & Registration page contains three provisional pricing periods and no usable category-by-period fee comparison. Introduce an institutional registration experience that communicates the supplied fee schedule clearly without implying that payment is live.

## What Changes

- Refresh the existing /venue-registration page, not the entire website, with a headline, registration status, five category cards, fee comparison and important dates.
- Replace obsolete planned tiers and sidebar wording with the latest proposed five-category, four-period fee schedule and pricing principles; retain venue, support, hybrid and EasyChair content.
- Apply the composition of the reference image, not its branding, red gradient, unrelated text, or exact styling; use CAMoS tokens.
- Display the proposed first-author fee reduction, online pricing principles and conditional IEEE publication-cost inclusion, with no implied sponsorship or approval.
- Update canonical content, content guard and development-only design reference.

## Capabilities

### New Capabilities

- `registration-presentation`: category and period pricing, dates, status and responsive presentation.

### Modified Capabilities

None; the existing site requirements remain in force.

## Impact

Affected: src/pages/venue-registration.astro, src/content.ts, src/content-strings.ts (current implementation behind content facade), src/styles.css, src/pages/design-system.astro, scripts/check-content.mjs and tests. Check homepage links and sidebar for stale wording. No new public route, framework, checkout, API, database, credentials, participant data collection, or production payment activation. Payment integration is a separate dependent change.
