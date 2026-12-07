## ADDED Requirements

### Requirement: Stripe hosted card payment

Stripe card payments SHALL use server-created hosted Checkout sessions and authoritative verification of signed events and payment state.

#### Scenario: Valid paid session

- **WHEN** the signed event and server retrieval match order, account, currency and exact paid amount
- **THEN** the order is eligible for confirmation

#### Scenario: Forged event

- **WHEN** signature, timestamp or account mismatch occurs
- **THEN** the event is rejected and no order changes

#### Scenario: Unpaid completion

- **WHEN** a completion event reports an unpaid or incomplete payment
- **THEN** registration remains pending

### Requirement: InfinitePay Pix verification

InfinitePay SHALL use hosted checkout and independently confirm each payment using the official server-side verification interface; unsigned webhook and browser return MUST NOT authorize confirmation.

#### Scenario: Forged notification

- **WHEN** an unsigned event or redirect claims payment
- **THEN** the server verifies against its stored attempt via payment_check before any confirmation

#### Scenario: Verified Pix

- **WHEN** trusted response proves the expected merchant/order/transaction, exact BRL amount and Pix capture
- **THEN** the attempt may be marked paid exactly once

#### Scenario: Unsupported method control

- **WHEN** Pix-only configuration cannot be verified
- **THEN** the method remains disabled until an accurately labelled approved alternative exists

### Requirement: Wise Business bank transfer

Wise transfers SHALL be reconciled against credited EUR funds using verified business account details and unique references.

#### Scenario: Receipt only

- **WHEN** a participant supplies a screenshot or receipt
- **THEN** the order remains pending

#### Scenario: Verified statement

- **WHEN** authorized staff verifies exact credited funds and second approval is recorded
- **THEN** the order is eligible for confirmation

#### Scenario: Mismatch

- **WHEN** reference, amount or currency differs
- **THEN** the payment is held for manual review

### Requirement: Payment exceptions and reconciliation

The service SHALL support reconciliation of failed, duplicate, delayed, refunded and disputed payments without corrupting registration state.

#### Scenario: Out-of-order events

- **WHEN** a delayed pending event arrives after payment
- **THEN** the paid state is not regressed

#### Scenario: Refund or dispute

- **WHEN** verified provider or authorized staff evidence reports a refund or dispute
- **THEN** the appropriate state and audit trail are recorded and staff alerted
