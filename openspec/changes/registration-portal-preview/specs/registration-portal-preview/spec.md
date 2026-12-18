## ADDED Requirements

### Requirement: Isolated visual preview

The project SHALL offer a local-only participant and staff preview using fictitious records, with no live account, payment, upload or EasyChair connection.

#### Scenario: Production build

- **WHEN** the project is built for production
- **THEN** preview routes and entry links are not generated

#### Scenario: Participant journey

- **WHEN** a reviewer selects a registration category and completes the form
- **THEN** conditional requirements, a proposed price, review and simulated status are displayed

#### Scenario: Staff journey

- **WHEN** a reviewer opens the staff preview
- **THEN** registrations, verification, author matching, finance, reporting and settings are presented in a separate operational layout

### Requirement: Separate account and conference registration

The preview SHALL distinguish account creation, sign-in, email code verification, conference registration and staff entry.

#### Scenario: Register then resume

- **WHEN** a reviewer creates a sample account, starts the registration and saves a draft
- **THEN** the participant sees a resumable draft at the saved step after signing out and signing in as the same sample account

#### Scenario: Switch accounts

- **WHEN** a reviewer signs in as a different sample participant
- **THEN** the previous account's draft, registration and payment status are not shown in the participant interface

#### Scenario: Email OTP

- **WHEN** the reviewer uses email sign-in
- **THEN** a clearly labelled fictitious code is shown in the preview and verification rejects an incorrect, expired or reused code

#### Scenario: Staff entry

- **WHEN** a participant opens the administrative route without the staff demonstration session
- **THEN** the separate staff entry page is shown, not the administrative records

The offline demo does not enforce production authorization or durable storage. Real authentication and server-side permissions must be qualified as a separate release gate.
