# Spec Delta

## Purpose

Defines the production configuration and release boundary for authenticating participants through the existing passwordless identity flows without confusing sandbox qualification with production readiness.

## ADDED Requirements

### Requirement: Production participant authentication uses explicit shared data configuration
Participant identity SHALL use `APPWRITE_ENV=production` and the configured participant/data Appwrite project shared with participant identity links, registrations, and admin data. The service MUST fail closed on a missing or invalid declared mode, missing required settings, or an explicitly checkable mismatch; opaque project IDs and keys MUST NOT be claimed as automatically sandbox-detectable.

#### Scenario: Required configuration or declared mode is invalid
- **WHEN** a production authentication request arrives with missing required settings or a missing, unsupported, or non-production declared mode
- **THEN** the service rejects the request before authenticating a participant or accessing identity data

#### Scenario: Opaque project or key value lacks provenance evidence
- **WHEN** a project ID or service key has not been independently verified as belonging to the approved production participant/data project with the required permissions
- **THEN** its string value alone is not treated as production qualification, and production authentication remains disabled

### Requirement: Production participant sign-in preserves verified identity contracts
Production participant sign-in SHALL use only the passwordless email OTP and verified provider flows already specified for participant identity, and MUST preserve explicit identity linking and server-owned account association. The service MUST reject missing or malformed provider settings and explicit mode mismatches where the provider exposes a verifiable mode, but MUST NOT claim to infer environment from opaque OAuth client IDs or secrets.

#### Scenario: Provider proof is not linked to the participant account
- **WHEN** an external identity completes its provider flow without the existing verified contact-ownership and explicit-linking requirements
- **THEN** the service does not associate that identity with a participant account or establish a session

#### Scenario: Provider configuration is missing or explicitly mismatched
- **WHEN** a configured provider lacks required settings or declares a mode that conflicts with the selected environment where that mode is verifiable
- **THEN** that sign-in flow fails closed without falling back to an unverified identity or a different provider

### Requirement: Production participant authentication remains disabled until qualified
Production authentication and dependent participant features SHALL be disabled by default and MUST only be deliberately enabled after the actual participant/data project, runtime-key and provider-account provenance, required permissions, routing and deployment readiness have been independently verified and owner-approved.

#### Scenario: Production environment is prepared but not approved
- **WHEN** production resources or configuration are prepared but one or more required approvals or qualification evidence is absent
- **THEN** participant authentication and dependent production features remain disabled

#### Scenario: Production activation prerequisites are complete
- **WHEN** every documented production prerequisite has been independently evidenced and approved by the authorized owner
- **THEN** an authorized operator may perform the separately approved activation without changing sandbox behavior
