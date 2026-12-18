## ADDED Requirements

### Requirement: Policy-gated cancellation and refund

The system SHALL freeze new charges after a cancellation request, require separate authorized staff for financial approval, and derive a full refund from verified original settlement. No provider return URL alone SHALL confirm a refund.

#### Scenario: Refund authorization

- **WHEN** two distinct authorized finance staff approve a requested full refund
- **THEN** a durable processor verifies original provider settlement and uses a bounded idempotent refund request; ambiguous outcomes require review.

### Requirement: Evidence and pricing integrity

The system SHALL preserve immutable document versions, require version-specific review, and enforce approved fee-period boundaries and price locks server-side.

#### Scenario: Expired quote

- **WHEN** the approved quote expires before a payment attempt
- **THEN** the participant must explicitly accept the current price before a new checkout.

### Requirement: Scoped operational procedures

The system SHALL restrict role changes to separately authorized managers and prevent self-elevation; attendee check-in and certificate issuance SHALL require payment evidence and applicable requirements.

#### Scenario: Public certificate lookup

- **WHEN** a verifier supplies an exact certificate code and matching name
- **THEN** the system returns only validity and issuer, without exposing the participant register.

### Requirement: Bounded background work

The system SHALL use durable idempotency, scoped events and explicit enable flags for periodic reconciliation, receipt retry, document retention and approved redaction.

#### Scenario: Retention

- **WHEN** a superseded document reaches its approved retention interval
- **THEN** only the verified superseded file may be removed, with an audit trail; the current file and financial history remain intact.

### Requirement: Bounded payment recovery

The system SHALL allow a new attempt only after the previous checkout is proven terminal unpaid by the provider, preserve previous immutable financial metadata, use a distinct attempt idempotency key and reject ambiguous provider outcomes.

#### Scenario: Delayed callback

- **WHEN** an authenticated callback refers to a retired attempt
- **THEN** the system shall validate the historical reference and never bind it to the current attempt; contradictory provider evidence freezes new checkout.

### Requirement: Partial refund and dispute tracking

The system SHALL calculate a cancellation's partial refund only from an approved policy percentage and the verified original settlement. A dispute SHALL be retrieved from the provider and bound to the exact payment; acknowledgment SHALL NOT resolve the dispute or release a hold.

#### Scenario: Unknown refund result

- **WHEN** a finance operator records an existing refund reference after an approved refund enters manual review
- **THEN** the processor shall only retrieve and verify the reference, never issue another refund.

### Requirement: Approved restricted account deletion

The system SHALL require explicit participant consent, approved retention policy, independent staff authorization, completed eligible redaction and a dedicated participant project before disabling and deleting an account. Financial, staff, audit and external identity provider accounts SHALL NOT be automatically deleted.

#### Scenario: Interrupted deletion

- **WHEN** deletion is interrupted after account disablement
- **THEN** the persisted state permits bounded continuation after revoking sessions and verifying ownership, without deleting an unrelated account.

### Requirement: Operational visibility and notices

Financial exports SHALL be limited, audited, permission-scoped, free of unnecessary personal data and formula injection. Status notices SHALL use a private persistent event outbox, fixed templates, idempotency and verified current contact.

#### Scenario: Export of an unsettled amount

- **WHEN** a staff finance operator exports a registration lacking verified settlement or fee evidence
- **THEN** unknown monetary fields shall remain empty rather than being inferred.
