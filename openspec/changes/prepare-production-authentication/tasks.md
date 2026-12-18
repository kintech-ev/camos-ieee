# Tasks

## 1. Participant Production Configuration

- [x] 1.1 Add an explicit fail-closed production identity configuration contract while preserving the existing participant OTP and verified ORCID, Google, and Microsoft flows and keeping production authentication disabled; verify missing settings and invalid or inconsistent explicit mode declarations in identity security tests, without attempting to infer environment from opaque IDs or keys.
- [x] 1.2 Verify provider flows reject missing or malformed settings and explicitly incompatible modes only where the provider exposes a verifiable mode; cover cases with fixtures and document that opaque OAuth client values require external provenance qualification.
- [x] 1.3 Document participant production configuration, approved secret delivery, callback setup, disabled defaults, and rollback in the operator guide without inventing account IDs, provider choices, origins, or secret values; verify documented configuration matches the production contract.

## 2. Staff Production Configuration

- [x] 2.1 Replace the staff Worker’s sandbox-only environment restriction with explicit sandbox/production validation while preserving pre-provisioned identities, email OTP plus TOTP, current session checks, and server-side authorization; verify missing/non-production declared mode and equality between configured staff/data project IDs are rejected, and sandbox regression tests still pass.
- [x] 2.2 Add a distinct staff production Wrangler environment with authentication and every administrative mutation or dependent feature disabled, no routes or credentials, and project values supplied only through approved runtime configuration; verify configuration tests and the installed Wrangler dry run.
- [x] 2.3 Document staff project isolation, authorized account and role provisioning, MFA enrollment, secret entry, disabled defaults, and rollback without creating a username/password login; verify operator instructions do not include secret values or unapproved production identifiers.
- [x] 2.4 Verify unknown staff identities cannot self-provision, missing email/TOTP factors are rejected, and permission revocation takes effect on subsequent requests in staff security tests.

## 3. External Production Prerequisites

- [ ] 3.1 **External prerequisite:** Provision one production participant/data Appwrite project for participant identity links, registrations, and admin data, plus a distinct production staff-identity project; apply reviewed schemas and permissions, verify actual project/key provenance and least-privilege scopes through trusted account controls, and record non-secret evidence.
- [ ] 3.2 **External prerequisite:** Have the authorized owner select which already-supported participant providers to use; provision their real applications and approved callbacks, verify client provenance in trusted provider controls, configure production email delivery, and test real OTP/provider sign-in and explicit identity linking without recording credentials.
- [ ] 3.3 **External prerequisite:** Provision eligible staff accounts and server-authorized roles through the approved identity process, enroll email OTP and TOTP, and verify access with real staff identities; do not create or distribute a local admin username/password.
- [ ] 3.4 **External prerequisite:** Obtain approval for production origins, hostnames, routes, deployment targets, and secret-delivery controls; verify the exact configuration and dry runs while keeping production authentication and operations disabled.
- [ ] 3.5 **External prerequisite:** Complete independent qualification against the real production services for participant authentication, provider/email delivery, staff MFA, role revocation, the shared participant/data versus separate staff-identity project boundary, actual project/key/client provenance, session handling, and failure/rollback paths; record reviewer-approved, non-secret evidence.
- [ ] 3.6 **External prerequisite:** Obtain written owner approval for the exact provider set, staff roles, production routes, enabled capabilities, activation window, and rollback authority; retain the approval outside source code.
- [ ] 3.7 **External prerequisite:** Only after tasks 3.1–3.6 are evidenced, have the authorized operator separately approve and perform the specific production activation and deployment; verify the intended production endpoints and immediately confirm the documented disable/rollback control.

## 4. Integration Verification

- [x] 4.1 Run `npm run spec:validate` and verify this change and its scenarios are strict-valid.
- [x] 4.2 Run the focused identity, admin, and configuration tests plus production Worker dry runs; report sandbox fixture results separately from external qualification evidence.
- [x] 4.3 Run `npm run check` and record its exit code and evidence.
