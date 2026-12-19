# Tasks

## 1. Environment Contract

- [x] 1.1 Replace the sandbox-only environment guard with a validated sandbox/production contract and verify missing or mismatched `PAYMENT_ENV` and `APPWRITE_ENV` fail in payment tests.
- [x] 1.2 Add a shared mode-derived provider contract for Stripe, PayPal and checkout destinations, and verify cross-mode configuration is rejected.
- [x] 1.3 Add a production-live mutation guard with committed configuration disabled by default, and verify checkout, capture and refund operations do not mutate providers while it is disabled.

## 2. Provider Integrations

- [x] 2.1 Make Stripe checkout, webhook, settlement, refund and dispute verification enforce the configured `livemode`, and verify sandbox and production fixture tests pass without weakening binding checks.
- [x] 2.2 Make PayPal use mode-specific API, checkout, certificate and linked-resource hosts, and verify spoofed, sandbox/live cross-mode and attacker-controlled URLs are rejected.
- [x] 2.3 Preserve stable sandbox and production idempotency scopes, and verify repeated operations remain deterministic and separated by Appwrite project, event and payment mode.

## 3. Participant Payment Flow

- [x] 3.1 Update the identity payment bridge and participant client to accept only the server-approved Stripe and PayPal hosts for the active response, and verify the registration and route security tests.
- [x] 3.2 Remove sandbox-specific success copy from the production-capable UI and verify DOM tests or generated client tests still expose status without claiming attendance or final confirmation.
- [x] 3.3 Update payment API and release documentation for sandbox and production behavior, active kill switches, read-only production mode and rollback.

## 4. Wrangler And Appwrite

- [x] 4.1 Add a production environment to `wrangler.payments.jsonc` and the matching private service binding in the identity configuration, with all live mutation flags false, and verify config tests and both environment dry runs.
- [x] 4.2 Extend the local Appwrite schema generator to emit credential-free sandbox or production manifests, keep remote application out of scope, and verify schema tests and generated output contain no secrets.
- [x] 4.3 Document production Wrangler secret names, isolated Appwrite provisioning, webhook registration, observability, rate-limit and rollback steps, and verify each command against the installed Wrangler version.

## 5. External Qualification

- [ ] 5.1 Provision and verify a separate production Appwrite project, exact tables, indexes, row security, permissions, least-privilege keys, transactions and recovery behavior, and attach qualification evidence.
- [ ] 5.2 Run authenticated Stripe sandbox and PayPal sandbox end-to-end checkout, return, capture, webhook retry, refund, dispute and reconciliation scenarios, and attach provider/dashboard evidence.
- [ ] 5.3 Register and verify production Stripe and PayPal webhook endpoints with live-mode disabled, and record signature verification, duplicate delivery, out-of-order event and operational alert evidence.
- [ ] 5.4 Complete an independent production security review of staged configuration and deployed code, and resolve every confirmed critical or high finding.
- [ ] 5.5 Obtain owner approval for the production fee catalogue, policy version, cancellation/refund policy, credentials, routes, launch window and monitored canary; record the approval separately from code acceptance.

## 6. Release Verification

- [x] 6.1 Run `npm run spec:validate` and verify the production-readiness change is strict-valid with all requirement scenarios traceable to code or external evidence.
- [x] 6.2 Run the focused payment, registration, adapter, scheduled-task and route tests, then run `npm run check` and report its exit code and evidence.

## Workflow follow-up

- Apply the change only after the external qualification inputs and approvals for each remaining task are available.
- Archive and sync the change only after independent review and release acceptance.
