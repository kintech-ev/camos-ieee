# Tasks

## 1. Identity contract and compatibility

- [x] 1.1 Characterize current OAuth, identity mapping, session ownership and ORCID behavior with focused regression tests before changing them.
- [x] 1.2 Verify the installed Appwrite API contract and document how authenticated linking, session handoff and existing provider identities preserve explicit consent and ownership; record any unresolved incompatibility as a blocker. Verified `appwrite@30.1.0`; the contract blocker is recorded in `design.md` under Compatibility Blocker.

## 2. Sandbox OAuth integration

- [ ] 2.1 (Blocked by the Compatibility Blocker; do not enable until a compatible contract is verified.) Implement Appwrite-managed Google and Microsoft OAuth with trusted callback and session handling behind disabled defaults; test successful, failed, expired, replayed and mismatched flows.
- [ ] 2.2 (Blocked by the Compatibility Blocker; do not enable until a compatible contract is verified.) Preserve verified contact and explicit consent when linking, reject conflicts without leaving unauthorized sessions or identities, and test cross-account and email-only association attempts.
- [ ] 2.3 (Blocked by the Compatibility Blocker; do not enable until a compatible contract is verified.) Preserve registration owner IDs and safely reconcile existing provider mappings and sessions; test existing links, ambiguous mappings and verified recovery without email-only merging.
- [x] 2.4 Preserve ORCID and affiliation suggestions and the portal layout; run the existing identity and registration UI regression tests. No code changes were required; `npm run test:identity` (22 passed) and `npm run test:registration` (28 passed) succeeded, with layout verified by the existing DOM-contract tests rather than a visual browser check.
- [ ] 2.5 (Blocked by the Compatibility Blocker; Appwrite-managed provider configuration is not implemented.) Update the environment example and operator documentation for separate Worker settings, Appwrite-configured providers, approved callbacks, sandbox isolation and rollback; verify against the implemented configuration.

## 3. Qualification and integration

- [ ] 3.1 (Blocked by the Compatibility Blocker and unimplemented integration.) With authorized sandbox services, test both providers in real browsers, account linking and conflicts, callbacks, cookies, revocation, mapping continuity and rollback; record non-secret evidence and leave flows disabled if the security contract cannot be proven.
- [ ] 3.2 (Blocked until tasks 2.1–2.3 and 3.1 are complete.) Complete independent security and QA review of the implementation and sandbox evidence, resolve findings, and verify production remains disabled.
- [x] 3.3 Run `npm run spec:validate` and relevant identity, registration and configuration tests; record exit codes and distinguish mocked tests from real provider qualification. Local results: `spec:validate` exit 0 (22 passed), `test:identity` exit 0 (22 passed), `test:registration` exit 0 (28 passed), `test:routes` exit 0 (8 passed), `test:payments` exit 0 (56 passed), and `npm run check` exit 0 (includes `test:gates`). These are fixture/mock tests against the unchanged direct-provider implementation; real provider qualification was not run.
- [x] 3.4 Run `npm run check` and record its exit code. Exit 0; production auth remains disabled and Appwrite native OAuth flow is not implemented.
