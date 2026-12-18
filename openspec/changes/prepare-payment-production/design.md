# Design

## Context

The current payment Worker already owns server-issued quotes, immutable attempts, provider verification, durable webhook receipts, recovery, reconciliation, refunds and disputes. Its boundary is Appwrite, and the participant Worker calls it through a private Cloudflare service binding. The remaining obstacle is that provider and checkout contracts are compiled for sandbox: Stripe requires `sk_test_` and test objects, PayPal uses sandbox hosts, production mode is rejected, and the client accepts only sandbox checkout destinations.

The static Astro site remains independent. The private identity portal and payment Worker are the only production payment surfaces. Cloudflare secrets and Appwrite service keys remain outside committed files.

## Goals / Non-Goals

**Goals:**

- Support one reviewed code path with explicit sandbox and production provider contracts.
- Fail closed on environment drift, credential mismatch, cross-mode URLs and incomplete Appwrite configuration.
- Keep all live financial mutations disabled by default in the production Wrangler environment.
- Give operators a repeatable sequence for secrets, schema, webhooks, qualification, rollout and rollback.

**Non-Goals:**

- Activating live checkout during this change.
- Creating or changing real Stripe, PayPal or Appwrite accounts.
- Applying an Appwrite schema to a remote project.
- Approving fees, refund policy, registration periods or cancellation terms.
- Deploying Workers, attaching routes, changing DNS or changing GitHub Pages.
- Adding a provider SDK, UI framework or another backend.

## Decisions

### One mode-aware provider boundary

The payment module will derive a validated mode contract from `PAYMENT_ENV` and `APPWRITE_ENV`. Sandbox and production use fixed endpoint and checkout-host sets selected from that contract; arbitrary provider endpoint variables are rejected. Stripe IDs and events are validated using the expected `livemode` value, and production Stripe secrets must be live keys. PayPal production uses `api-m.paypal.com` while sandbox uses `api-m.sandbox.paypal.com`; certificate postback and linked-resource checks use the matching first-party host set.

This is safer than sprinkling environment checks across routes and prevents a mixed configuration from creating a sandbox attempt with a live credential. A generic `PROVIDER_BASE_URL` was rejected because it would expand SSRF and misconfiguration risk.

Stripe's documented Refund object does not expose `livemode`. Refund mode is
established using the mode-specific key and the bound Checkout Session,
PaymentIntent and Charge evidence; succeeded refund verification checks the
linked Charge's mode rather than requiring an undocumented refund field.

### Separate flags for sandbox and live checkout

`ENABLE_SANDBOX_CHECKOUT` continues to control test transactions. A new `ENABLE_LIVE_CHECKOUT` controls provider creation, capture and refund mutations in production. Reading and verifying stored evidence remains available in production when the mutation flag is off, which supports a safe staged deployment and incident response.

The production Wrangler configuration commits `false`. A single `ENABLE_CHECKOUT` flag was rejected because a reused or promoted configuration could inadvertently authorize live money movement.

### Production configuration is an environment, not a code fork

`wrangler.payments.jsonc` gains a production environment with a production Worker name and disabled payment mutation flags. Identity receives the corresponding private service binding only in its production environment. No production identifiers or credentials are committed. Wrangler secrets are set separately and are not represented in `.dev.vars`.

Existing preview defaults remain sandbox and disabled. This preserves the current preview while allowing `wrangler deploy --env production --dry-run` to validate packaging. The Cloudflare configuration schema and installed Wrangler 4.172.1 remain authoritative.

### Appwrite schema generation stays credential-free

The schema generator remains a local manifest generator and never connects to Appwrite. It accepts an explicitly selected environment so the same checked schema can be emitted for an isolated production project, but it does not output API keys or apply tables. Operators create a separate production project and apply the manifest through an approved process after reviewing indexes, row security and service-key scopes.

This avoids duplicating the schema while preserving the current rule that all rows use private permissions and trusted service keys. Real transaction, permission and retention behavior still require sandbox and production qualification against the deployed Appwrite API version.

### Client validation mirrors but does not replace server validation

The client permits only fixed Stripe and PayPal first-party checkout hosts for the configured response shape, including the live PayPal host. The server remains authoritative for origin, amount, owner, provider, quote and settlement. UI text must describe provider verification without claiming the environment is sandbox.

The response includes the payment environment so the client can apply the
matching destination allowlist. The identity bridge rejects an environment that
does not match its own Appwrite environment before forwarding the response.

### Operational readiness is evidence, not an unchecked task

Release documentation records the exact sandbox E2E matrix, required real Appwrite checks, webhook subscriptions, dry-run commands, security review and owner approval. Tests will cover mode selection, key/`livemode` mismatches, first-party host allowlists, disabled production mutations and configuration defaults. Production remains blocked when these external checks lack evidence.

## Requirement traceability

The test evidence below uses local fixtures, not real provider or Appwrite
accounts. The numbered external tasks remain open until their evidence exists.

| Requirement scenarios | Implementation | Evidence |
|---|---|---|
| Missing or inconsistent mode | `workers/registration-payment/security.mjs`, `workers/registration-payment/index.mjs` | `tests/payment-security.test.mjs`: owner restriction and configuration checks |
| Sandbox and production Stripe evidence | `workers/registration-payment/providers.mjs`, `workers/registration-payment/webhooks.mjs` | `tests/payment-security.test.mjs`, `tests/lifecycle-security.test.mjs`, `tests/operational-security.test.mjs`: mode-specific checkout, settlement, webhook, refund and dispute fixtures |
| Sandbox and production PayPal destinations | `workers/registration-payment/security.mjs`, `workers/registration-payment/providers.mjs` | `tests/payment-security.test.mjs`: mode-specific API, checkout and certificate host fixtures |
| Disabled production checkout or capture | `workers/registration-payment/index.mjs`, `wrangler.payments.jsonc` | `tests/payment-security.test.mjs`: disabled creation and capture fixtures |
| Disabled production refund | `workers/registration-payment/lifecycle.mjs` | `tests/lifecycle-security.test.mjs`: deferred creation and pending-refund verification |
| Valid and invalid or cross-mode checkout URL | `workers/identity/registration-payment.mjs`, `src/identity/registration.js` | `tests/registration-security.test.mjs`, `tests/registration-ui.test.mjs`: bridge and browser destination fixtures |
| Incomplete production Appwrite configuration | `workers/registration-payment/security.mjs`, `workers/registration-payment/appwrite.mjs` | `tests/adapter-contract.test.mjs`, `tests/payment-security.test.mjs`: missing configuration fails closed; real project qualification is task 5.1 |
| Credential-free production schema | `scripts/appwrite-schema.mjs` | `tests/registration-security.test.mjs`: production schema contains no fixture credentials |
| Incomplete qualification | `wrangler.payments.jsonc`, `README.md` | Live checkout defaults to false. Tasks 5.1–5.5 and owner-controlled release procedures remain open; the flag does not automatically verify qualification evidence. |

## Risks / Trade-offs

- [Risk] A live secret is paired with sandbox mode or vice versa → reject incompatible key, endpoint and `livemode` values before provider mutation.
- [Risk] A production config is copied from sandbox with disabled-only naming → use separate `PAYMENT_ENV`, `APPWRITE_ENV` and `ENABLE_LIVE_CHECKOUT`, with configuration tests.
- [Risk] Provider APIs return new checkout links or IDs → fail closed and update the allowlist only after checking first-party documentation and tests.
- [Risk] A webhook succeeds locally but cannot bind to the production registration record → retain a durable pending receipt and report a retryable reconciliation failure.
- [Risk] Production Appwrite permissions differ from the manifest assumptions → qualify real transactions and row security before enabling live checkout.
- [Risk] Existing credentials or routes remain after rollback → disable live checkout first, retain read-only reconciliation, and deploy a prior Worker version if code must be rolled back.
- [Risk] Real provider end-to-end testing creates financial or privacy evidence → use documented synthetic participants, approved low-value tests and the existing owner-scoped audit/review path.

## Migration Plan

1. Implement the mode contract, production provider hosts, production UI allowlist and production-disabled Wrangler environments.
2. Generate and review the schema manifest for a new Appwrite production project without applying it automatically.
3. Run mode-specific tests, strict OpenSpec validation, `npm run check` and production Worker dry runs.
4. Provision a separate Appwrite project and least-privilege service key; apply and verify the approved schema, permissions, indexes and transaction behavior.
5. Set production secrets through Wrangler and register Stripe and PayPal production webhook endpoints without enabling checkout.
6. Qualify authenticated participant Appwrite flows, provider webhooks, sandbox checkout/capture/refund/dispute paths and production read-only configuration.
7. Obtain owner approval for fees, policies, production credentials, risk acceptance and a launch window.
8. Enable `ENABLE_LIVE_CHECKOUT`, deploy only the intended production payment environment, perform an approved canary and monitor webhook, reconciliation and financial review signals.

Rollback begins by setting `ENABLE_LIVE_CHECKOUT` back to false. The service continues preserving and reconciling verified evidence while live creation, capture and refund mutations are unavailable. If the code itself regresses, roll back the Worker version after disabling checkout; Appwrite data and provider transactions are not rolled back.

## Open Questions

- Which Cloudflare account, route and Worker service names are approved for identity and payment production environments?
- Which Stripe account, PayPal Business account, webhook endpoints and merchant IDs are the approved production targets?
- Which separate Appwrite project, endpoint, database and table IDs will hold production data?
- Which approved fee catalogue, policy version, refund/cancellation policy and launch window must be represented in production variables?
- Does the independent security reviewer require a specific production cutover or canary evidence format beyond the repository receipt?
