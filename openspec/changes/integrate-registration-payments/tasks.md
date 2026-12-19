## Implementation

- [x] Separate sandbox Worker and provider REST adapters.
- [x] Appwrite JWT ownership contract and immutable attempt storage adapter.
- [x] Server-approved quote enforcement and strict amount/currency verification.
- [x] Stripe signature and PayPal webhook postback verification.
- [x] Synthetic UI and local adversarial tests.
- [x] Implement real authentication, verified identity mapping and registration quote issuer.
- [ ] Provision and verify private Appwrite tables and sandbox credentials (runbook and schema generator ready in docs/APPWRITE-PRODUCTION-PROVISIONING.md; provisioning itself remains external).
- [x] Wire authenticated participant UI and return page (local DOM contract tests); provider E2E qualification remains open.
- [x] Persist verified webhook event IDs, deduplicate processed events, retain pending receipts, validate settlement eligibility and preserve evidence on review.
- [x] Implement scheduled webhook replay/recovery, transactional fulfillment/outbox, reconciliation, dispute/refund lifecycle, finance audit and monitoring.
- [x] Run local SAST, dependency audit, production build and release gates.
- [ ] Complete browser/provider E2E and independent production security review in authorized environments.
- [ ] Approve fees, policies and live configuration in a separate release.
