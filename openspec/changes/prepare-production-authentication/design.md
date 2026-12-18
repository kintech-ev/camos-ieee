# Design

## Context

See proposal.md for the motivation and scope. Participant identity already has sandbox OTP and verified ORCID, Google, and Microsoft flows, plus a production Wrangler environment whose authentication and dependent features default off. Participant identity-link rows, registrations, and admin operational data use the shared participant/data Appwrite project configured by `APPWRITE_PROJECT_ID`. Staff authentication and staff roles use a separate Appwrite staff-identity project configured by `STAFF_APPWRITE_PROJECT_ID`; the current Worker rejects equality between those IDs. Staff authentication also uses pre-provisioned identities, email OTP followed by TOTP, and server-side permissions, but its Worker currently accepts only `APPWRITE_ENV=sandbox` and its Wrangler file defines no production environment. Existing automated provider tests use fixtures; they are not real-provider qualification.

The public site remains static. The existing two-project boundary is preserved: participant identity, registrations, and admin data share the participant/data project; staff identity remains in its distinct project. No third project or data migration is proposed. No production hostnames, routes, account identifiers, or provider-client credentials have been approved in this change.

## Goals / Non-Goals

**Goals:**

- Make the existing participant and staff authentication contracts configurable for production without introducing alternate login methods.
- Fail closed on missing configuration, invalid or inconsistent explicit mode declarations, and checkable project-ID collisions; keep production feature flags disabled by default.
- Require external verification of the actual environment and permissions behind opaque Appwrite project IDs/keys and OAuth client values before activation.
- Give operators a credential-free, reviewable configuration and qualification sequence that distinguishes local tests from real external evidence.
- Preserve the shared participant/data project and distinct staff-identity project, existing MFA and authorization rules, and sandbox behavior.

**Non-Goals:**

- Creating production Appwrite projects, applying remote schemas, creating staff accounts or credentials, or enrolling MFA.
- Choosing new OAuth/OIDC providers or creating provider applications; the existing participant provider set remains unchanged.
- Enabling production authentication, registration, or administration; entering live secrets; approving a release; or performing qualification.
- Selecting production origins, routes, DNS, accounts, or deployment targets, or deploying any Worker.

## Decisions

### Extend the existing identity flows; do not create an alternate login

Participant production authentication uses the existing email OTP and verified provider flows, including their explicit account-linking and session rules. Staff production authentication continues to require pre-provisioned accounts, email OTP plus TOTP, current server-side permissions, and current session checks. A local username/password flow or a shared participant/staff session was rejected because either would weaken the established identity boundaries.

### Preserve the shared participant/data project and distinct staff-identity project

Participant identity links, registrations, and admin operational records continue to use the configured participant/data project (`APPWRITE_PROJECT_ID`). Staff authentication and staff roles use the separate staff-identity project (`STAFF_APPWRITE_PROJECT_ID`). The existing explicit inequality check prevents the configured staff and participant/data project IDs from being the same; splitting admin data or participant identity into another project is an unapproved migration and is not part of this design.

Runtime checks can enforce the declared `APPWRITE_ENV`, required settings, well-formed endpoints, and project-ID inequality. They cannot establish actual environment provenance from opaque Appwrite project IDs, Appwrite keys, or OAuth client IDs/secrets. A value that looks like a valid ID or key is not proof that it belongs to production, and no format-based sandbox-detection guarantee is specified. Operators must verify the actual projects, service-key scopes, provider applications, and credentials through their trusted provider/account controls and real qualification before activation. Provider-specific mode checks apply only where the provider exposes a verifiable mode (for example, the configured ORCID environment); opaque OAuth client values require external provenance verification.

### Production configuration is prepared but inert

Production environments may be represented in versioned configuration only with authentication, registration, and administrative operation flags disabled. No public route, DNS, or automatic deployment is added. An operator must separately configure real secrets and approved origins, verify qualification evidence, obtain owner approval, and activate only the specifically approved capability. Committing real values or setting a production enable flag in this change was rejected.

### Treat external qualification as evidence, not a local test result

Unit and configuration tests can prove fail-closed behavior for missing settings, explicit mode mismatches, project-ID collisions, flag defaults, and regression of existing session contracts. They cannot prove the actual environment or permissions behind opaque project IDs/keys/client values, nor that real Appwrite projects, OAuth applications, email delivery, MFA enrollment, routing, or production deployments work. Those remain explicit unchecked external tasks; qualification records must identify actual environments and evidence without storing secrets or unnecessary personal data in the repository.

### Keep provider choices constrained to existing behavior

No identity provider is added or substituted. Participant provider accounts and callback registrations are provisioned only for the existing supported provider set and only as selected and approved by the owner. If provider selection or identity policy changes, it requires a separate explicit decision before implementation.

## Risks / Trade-offs

- [Risk] Opaque sandbox project IDs, keys, or provider credentials are mistaken for production because runtime accepted their syntax → Make no provenance inference from opaque values; keep committed production flags false until trusted external project/provider verification, qualification evidence, and owner approval exist.
- [Risk] Staff and participant identities or admin data are accidentally combined → Preserve separate origins, projects, sessions, and server-side permission checks; include project-separation assertions in local tests and production qualification.
- [Risk] Mocked provider tests are mistaken for live readiness → Label test evidence as local fixtures and leave real Appwrite, provider, email, MFA, routing, and independent qualification tasks unchecked until observed.
- [Risk] Provider callback URLs or hostname decisions are guessed → Keep exact origins and route registration external and unresolved until an authorized owner supplies them.
- [Risk] Production OAuth secrets or Appwrite service keys enter version control → Document secret entry through the approved secret manager/CLI, scan configuration fixtures, and never put secret values in tracked files.
- [Risk] Existing sandbox behavior regresses while adding production mode → Keep sandbox mode unchanged and require sandbox regression tests alongside production configuration tests.

## Migration Plan

1. Implement mode-aware participant and staff configuration while preserving all current authentication controls and disabled production defaults.
2. Add the separate staff production Wrangler environment without routes, DNS, or credentials; verify configuration tests and local dry runs.
3. Update operator instructions to distinguish secret handling, account/provider provisioning, callback/origin approval, routing/deployment, qualification, activation, and rollback.
4. Before activation, owners provision one production participant/data Appwrite project shared by participant identity links, registrations, and admin data, plus a distinct production staff-identity project. They verify actual project/key provenance and permissions, provision staff through the approved identity process, configure the selected existing participant provider accounts and email delivery, and complete MFA enrollment.
5. Obtain approval for exact providers, origins, routes, deployments, roles, and activation scope. Independently qualify the real production sign-in, session, MFA, revocation, provider, and Appwrite paths and record non-secret evidence.
6. Only after every external prerequisite succeeds, an authorized operator may perform a separately approved activation. This change itself does not activate or deploy production authentication.

Rollback disables the specific production authentication and dependent-feature flags first, then removes or rolls back only the approved production route/deployment. Sandbox configuration and accounts remain isolated and unchanged. Production session/data cleanup and any incident response follow the approved operator procedure; no rollback assumes that external account or provider state can be undone by reverting code.

## Open Questions

- Which existing participant providers, if any, will the authorized owner provision for production, and what approved client registrations and callback origins will they use?
- What two production Appwrite project identifiers (participant/data and staff identity), API endpoints, table IDs, and approved secret-delivery mechanism will the authorized operators supply?
- Which production hostnames, routes, deployment targets, activation window, and responsible owner will be approved?
- What evidence format will the independent reviewer require for real Appwrite, provider, staff MFA, and route qualification?
