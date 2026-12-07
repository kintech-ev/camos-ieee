## Why
CAMoS requires reliable international registration payments with card, Brazilian Pix and institutional bank transfer, without exposing payment credentials on its static website.

## What Changes
- Add a separate TypeScript payment backend and durable registration/payment store; preserve static Astro and GitHub Pages.
- Integrate Stripe Checkout for cards, InfinitePay hosted checkout for Pix and Wise Business EUR bank-transfer instructions with manual reconciliation initially.
- Add server-owned quotes, order lifecycle, verified payment confirmation, reconciliation, privacy controls and provider kill switches.
- Extend the registration UI only after refresh-registration-ui is implemented and reviewed.

## Capabilities
### New Capabilities
- `registration-orders`: registration, catalogue enforcement, quotes and lifecycle.
- `registration-payment-providers`: provider integrations and reconciliation.
- `registration-payment-security`: security, privacy and deployment controls.

### Modified Capabilities
None; the new service has its own deployment requirements, separate from the existing Pages delivery scope.

## Impact
Existing /venue-registration and canonical content; new backend API, database/migrations, operational docs, test suite, secrets configuration and separate deployment workflow. No merchant credentials in Pages, no client-side pricing authority, no stored card details, no automatic Wise confirmation without verified account/API entitlement, no migration to React/Next or replacement of Astro. No live activation without explicit business and security gates.
