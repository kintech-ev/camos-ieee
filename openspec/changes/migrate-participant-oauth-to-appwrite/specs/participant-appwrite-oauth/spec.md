# Spec Delta

## Purpose

Define secure participant sign-in and identity linking through the Appwrite
OAuth providers while preserving existing account ownership.

## ADDED Requirements

### Requirement: Appwrite-managed participant OAuth

Participant Google and Microsoft OAuth SHALL use the configured participant
Appwrite project's OAuth integration. Provider client credentials MUST be
configured in Appwrite and MUST NOT be required by the identity Worker.

#### Scenario: Configured provider signs in

- **WHEN** a participant selects an enabled Google or Microsoft provider and the Appwrite OAuth flow succeeds
- **THEN** the system validates the returned Appwrite session and applies the existing participant identity requirements before granting access

#### Scenario: Provider is unavailable or callback is invalid

- **WHEN** a provider is unconfigured or an OAuth flow fails, expires, is replayed, or returns an invalid session
- **THEN** the system fails closed without granting participant access or falling back to an unverified identity

### Requirement: Explicit, verified identity association

OAuth identity association MUST preserve verified contact ownership, explicit
link consent, and server-owned account association. An email match alone MUST
NOT authorize linking, account merging, or access to existing participant data.

#### Scenario: First provider association

- **WHEN** a participant requests to link an external identity
- **THEN** the association is allowed only after verified contact ownership and explicit consent bind it to the intended account

#### Scenario: Identity or email conflicts with another account

- **WHEN** provider association conflicts with a different account or would link an account solely by email match
- **THEN** the system refuses access and association and does not leave an unauthorized usable session or identity link

### Requirement: Existing identity and session continuity

The migration MUST preserve verified identity ownership and existing
registration access. If an existing provider mapping or session cannot be
safely reconciled, it MUST fail closed and require a verified recovery path.

#### Scenario: Previously linked provider

- **WHEN** a participant signs in with an existing verified provider identity
- **THEN** access is granted only to the same owner after the mapping has been verified, without creating an unrelated account or merging by email

#### Scenario: Ambiguous ownership

- **WHEN** an existing link cannot be securely associated with an Appwrite identity
- **THEN** no automatic migration or access to existing participant data occurs

### Requirement: ORCID and participant experience continuity

The existing verified ORCID flow and affiliation suggestions SHALL remain
available until a separately verified compatible integration replaces them.
The authentication layout SHALL remain unchanged.

#### Scenario: Participant uses ORCID

- **WHEN** a participant authenticates with ORCID
- **THEN** the existing verified ORCID linking and affiliation behavior remains in effect

### Requirement: Sandbox isolation and production safety

OAuth testing SHALL use a verified sandbox participant/data Appwrite project and
sandbox provider applications. Production authentication MUST remain disabled
until its existing qualification and approval requirements are met.

#### Scenario: Sandbox configuration is incomplete

- **WHEN** the project, provider or permitted callback configuration is missing or mismatched
- **THEN** OAuth fails closed without using production credentials or services as a fallback

#### Scenario: Production is not separately approved

- **WHEN** sandbox authentication has been configured or qualified without production approval
- **THEN** production authentication remains disabled
