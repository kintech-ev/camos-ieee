## ADDED Requirements

### Requirement: Server-authorized quote

The system SHALL create an attempt only for an owned eligible registration and a current approved server-issued EUR quote.

#### Scenario: Browser alters the price

- **WHEN** the browser submits a price or unsupported fields
- **THEN** the request is rejected and no provider charge is initiated.

### Requirement: Unique payment attempt

The system SHALL prevent concurrent payment attempts using different providers for the same registration.

#### Scenario: User changes gateway

- **WHEN** an existing attempt belongs to another gateway
- **THEN** the system requires reconciliation rather than creating another attempt.
