# Proposal

## Why

Participant identity already has real sandbox authentication flows, while staff authentication is deliberately isolated and available only in the sandbox; neither is authorized for production activation. A production-ready implementation path and fail-closed operator configuration are needed without provisioning accounts, selecting new providers, or enabling live authentication.

## What Changes

- Define production-safe participant and staff authentication contracts that preserve their existing identity methods, session protections, and authorization boundaries: participant identity links, registrations, and admin data remain in the shared participant/data project, while staff identity remains in its distinct project.
- Specify production configuration and operator guidance that keep authentication and dependent features disabled until their exact environments and prerequisites are qualified and explicitly approved.
- Make production provisioning, provider-account setup, hostname/routing and deployment, owner approval, and independent qualification explicit external release prerequisites.
- Do not create admin usernames/passwords, provision accounts or provider applications, activate production authentication, or attach production routes.

## Capabilities

### New Capabilities

- `participant-authentication-readiness`: Production-capable configuration and qualification boundaries for the existing passwordless participant identity flows.
- `staff-authentication-readiness`: Production-capable configuration and qualification boundaries for separately provisioned staff identity, MFA, and server-authorized roles.

### Modified Capabilities

None. The active participant-identity and admin-operations changes are not published main specs, and this change does not rewrite their existing contracts.

## Impact

This change concerns the private participant identity and staff administration Workers, their static authentication portals, the shared participant/data Appwrite project and distinct staff-identity project, Wrangler environments, operator documentation, and their security/configuration checks. It does not change public conference routes or content. Existing participant providers remain ORCID, Google, and Microsoft as specified by the active identity work; no additional provider is selected. Appwrite project IDs/keys and OAuth client values are opaque: runtime mode checks do not prove their actual environment or provenance, which must be externally qualified.

## Out of Scope

- Creating real Appwrite projects, staff accounts/roles, OAuth/OIDC applications, provider credentials, email-delivery configuration, MFA enrollment, or production secrets.
- Enabling production authentication or registration, selecting unapproved identity providers, issuing staff passwords, or changing the existing login model.
- Selecting production hostnames, adding routes/DNS, deploying Workers, changing public-site deployment, or approving production activation.
- Treating mocked tests or sandbox behavior as real-provider, production, or independent qualification evidence.
