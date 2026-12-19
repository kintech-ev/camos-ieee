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

### Requirement: Accessible participant registration wizard

The participant registration wizard SHALL expose required fields and validation errors programmatically, and SHALL move keyboard focus to the active step after navigation and to the submission status after a successful submission.

#### Scenario: Required registration field is missing

- **WHEN** a participant attempts to continue with a missing required field
- **THEN** the field is identified as invalid, its associated error is exposed, and focus moves to that field.

#### Scenario: Participant changes registration step

- **WHEN** a participant continues to or returns to a wizard step
- **THEN** focus moves to that step's heading.

#### Scenario: Registration is submitted

- **WHEN** the server accepts the registration
- **THEN** focus moves to the registration status announcement without claiming payment or attendance confirmation.
