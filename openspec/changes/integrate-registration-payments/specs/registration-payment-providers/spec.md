## ADDED Requirements

### Requirement: Sandbox Stripe and PayPal

The system SHALL integrate Stripe Checkout and PayPal Orders v2 with server-authorized amounts and sandbox-only credentials in this increment.

#### Scenario: Checkout disabled

- **WHEN** sandbox checkout has not been explicitly enabled
- **THEN** the system does not create a checkout.

### Requirement: Verified evidence

The system SHALL independently verify provider payment evidence, binding, amount and currency before recording payment.

#### Scenario: User returns from checkout

- **WHEN** a participant returns from a provider
- **THEN** a redirect alone does not mark payment as paid.
