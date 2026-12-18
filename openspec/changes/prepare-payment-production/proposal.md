# Proposal

## Why

The payment integration has complete sandbox behavior but is deliberately hard-coded to test credentials, sandbox provider endpoints and sandbox checkout URLs. The system now needs an explicit, fail-closed production configuration path for Stripe, PayPal and Appwrite without prematurely activating live charges.

## What Changes

- Add explicit sandbox and production payment modes selected by environment configuration.
- Validate provider credentials, endpoints, event modes and checkout destinations against the selected mode.
- Make the authenticated registration portal accept only the checkout destinations valid for the active provider mode.
- Define a production Wrangler environment and production-ready Appwrite schema/configuration workflow while keeping live checkout disabled by default.
- Add mode-specific unit and configuration tests, operator documentation and external qualification tasks.
- Keep live charges, production secrets, DNS changes, provider dashboards, schema application and deployment outside this change until owners provide credentials and approval.

## Capabilities

### New Capabilities

- `payment-production-readiness`: Fail-closed configuration, provider-mode validation and documented qualification required before live Stripe, PayPal or Appwrite payments can be enabled.

### Modified Capabilities

None.

## Impact

This change affects the Cloudflare identity and payment Workers, the authenticated registration payment UI, payment and Appwrite configuration, payment security tests, `wrangler.payments.jsonc`, deployment documentation and the `integrate-registration-payments` release tasks. It does not change the static public site, conference facts or `src/content.ts`. The production Stripe, PayPal and Appwrite accounts, their real credentials and external end-to-end qualification are not created by this change.
