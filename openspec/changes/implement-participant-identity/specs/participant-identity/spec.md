## ADDED Requirements

### Requirement: Passwordless participant identity

The system SHALL authenticate via Appwrite email OTP or verified ORCID, Google and Microsoft external identity, with verified contact email and secure server-side session lifecycle.

#### Scenario: Wrong email code

- **WHEN** a participant submits a wrong or expired code
- **THEN** the account session is not established.

### Requirement: Explicit provider linking

The system SHALL bind verified provider issuer and subject to a stable Appwrite account only after proven contact ownership and explicit link consent.

#### Scenario: Provider already linked elsewhere

- **WHEN** an authenticated external identity is already linked to a different Appwrite account
- **THEN** the system refuses the conflicting link and revokes the newly created session.

### Requirement: Owner-scoped profile

The system SHALL derive owner identity from the session and store editable participant information separately from verified identity and eligibility.

#### Scenario: ORCID affiliation suggestion

- **WHEN** a verified ORCID identity has accessible affiliation data and the institution field is empty
- **THEN** the system may suggest a value and allow manual edits.
