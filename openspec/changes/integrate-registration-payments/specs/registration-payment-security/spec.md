## ADDED Requirements

### Requirement: Owner isolation

The system SHALL authorize participant payments using a verified Appwrite account and server-side ownership checks.

#### Scenario: Another participant requests a payment

- **WHEN** a user requests a different account's registration
- **THEN** the system returns not found without revealing the other account.

### Requirement: Verified webhooks

The system SHALL authenticate provider webhooks and verify status independently before financial state changes.

#### Scenario: Forged webhook

- **WHEN** provider verification fails
- **THEN** the system rejects the event without recording a payment.

### Requirement: Independent financial evidence and review

The system SHALL retain verified settlement evidence independently of registration eligibility and SHALL NOT represent a revoked, changed, late or disputed payment as approved.

#### Scenario: Payment after cancellation

- **WHEN** the provider settles a transaction after approval has been revoked
- **THEN** the verified receipt is retained and the payment requires human review.

### Requirement: Durable event identity

The system SHALL record an authenticated supported webhook event before processing, deduplicate completed events and keep failures pending for redelivery or controlled recovery.

#### Scenario: Provider lookup fails

- **WHEN** provider verification is temporarily unavailable
- **THEN** the event remains pending and the endpoint reports a retryable failure.

### Requirement: Financial status freshness

The system SHALL identify stale financial status and revalidate it against the provider on refresh without erasing prior evidence.

#### Scenario: Refund after previous verification

- **WHEN** refresh reveals the previously settled payment no longer satisfies the provider contract
- **THEN** the attempt is marked for review.
