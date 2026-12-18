## Implementation

- [x] Separate sandbox Worker and provider REST adapters.
- [x] Appwrite JWT ownership contract and immutable attempt storage adapter.
- [x] Server-approved quote enforcement and strict amount/currency verification.
- [x] Stripe signature and PayPal webhook postback verification.
- [x] Synthetic UI and local adversarial tests.
- [ ] Implement real authentication, verified identity mapping and registration quote issuer.
- [ ] Provision and verify private Appwrite tables and sandbox credentials.
- [ ] Wire authenticated participant UI and return page; qualify provider E2E.
- [x] Persist verified webhook event IDs, deduplicate processed events, retain pending receipts, validate settlement eligibility and preserve evidence on review.
- [ ] Implement scheduled webhook replay/recovery, transactional fulfillment/outbox, reconciliation, dispute/refund lifecycle, finance audit and monitoring.
- [ ] Automated SAST, dependency audit, browser, build, E2E and independent production security review.
- [ ] Approve fees, policies and live configuration in a separate release.
