## 1. Prerequisites and architecture
- [ ] 1.1 Complete and review refresh-registration-ui; confirm approved catalogue, dates/time zone/windows/eligibility, first-author eligibility verification and online/discount precedence, entity, tax/invoice/refund and FX policy.
- [ ] 1.2 Verify each merchant account, settlement authorization, country/method support and Wise receiving details; resolve Pix-only and provider test access; record documentary evidence.
- [ ] 1.3 Approve backend hosting/region and data protection obligations, PCI scope, retention, threat model and operational owners. Keep all methods off.
## 2. Backend and order lifecycle
- [ ] 2.1 Scaffold minimal separate TypeScript runtime, database migrations, transactional constraints, access policy and separate environments; no browser service keys.
- [ ] 2.2 Implement versioned server catalogue, trusted schedule, EUR/BRL quotes, FX rounding/expiry, validated participant and billing fields.
- [ ] 2.3 Implement scoped ownership, idempotent order/attempt endpoints, recovery, state transitions, outbox and authenticated status.
- [ ] 2.4 Implement safe return URLs, no-store private responses, rate limits, CORS/CSRF, schema and payload limits, safe logs and secret manager.
## 3. Providers
- [ ] 3.1 Stripe: hosted card Checkout, idempotency, raw-body signature, retrieve authoritative state, match currency/amount/account, handle events and refunds/disputes.
- [ ] 3.2 InfinitePay: hosted checkout, unique order_nsu, BRL quote, verified method policy, unsigned webhook treated only as hint; payment_check and exact matching, retry/reconciliation/refund handling.
- [ ] 3.3 Wise: approved EUR bank instructions and unique reference, secure statement reconciliation, staff MFA and two-person approval for manual confirmation/refund and beneficiary configuration.
- [ ] 3.4 Implement reconciliation, duplicate/late/partial and overpayment handling, kill switches, alerting and recovery runbook.
## 4. Frontend
- [ ] 4.1 Extend approved registration UI with accessible registration form, authoritative quote and method choice; show exact currency, expiry, pending and failure states; use minimal TypeScript.
- [ ] 4.2 Add secure status/return handling within existing route or explicitly specify any new route; preserve base path, static output and no secrets.
- [ ] 4.3 Publish approved privacy, terms, refund and payment instructions; maintain disabled fallback when backend unavailable.
## 5. Adversarial testing and release
- [ ] 5.1 Unit/integration tests: all 20 prices across five categories and four periods, EUR 600 cap, online 50% relationship, first-author reduction and unresolved/unauthorized eligibility or stacking, boundary dates, stale quote, decimal rounding, eligibility, tampering, wrong currency/amount/account, expired attempt, concurrent submissions and event ordering.
- [ ] 5.2 Provider tests: forged/replayed Stripe signature, fake InfinitePay webhook/return, mismatched transaction, Wise fake receipt, duplicate credits, partial/overpayment, refunds/disputes and outages. Use mocks and actual supported test modes; document unavailable tests.
- [ ] 5.3 Verify XSS/CSRF/IDOR/SSRF/open redirects/injection, rate limits, staff access/MFA, secret leaks, log redaction and static artifact; use .agents/skills/security-audit and .agents/skills/opengrep per repository instructions; record commands and findings, block high/critical.
- [ ] 5.4 Run dependency audit, secret scan, SAST, backup/restore and reconciliation drills; ensure backend checks in CI and staging isolated from live.
- [ ] 5.5 Independent security and QA approval; obtain explicit finance/legal/organizer authorization and controlled provider verification before enabling individual live methods; no automatic deploy/activation.
- [ ] 5.6 Run openspec validate integrate-registration-payments --strict; resolve any failures.
- [ ] 5.7 Run npm run check, backend typecheck/tests and artifact audit; record commands/exit codes; do not mark complete on failure.
