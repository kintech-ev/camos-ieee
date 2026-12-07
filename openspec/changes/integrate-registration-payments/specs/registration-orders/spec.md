## ADDED Requirements

### Requirement: Server-owned registration quotes

The backend SHALL derive amount, currency, category, eligibility and period from an approved versioned catalogue and trusted clock, never client amounts.

#### Scenario: Tampered quote

- **WHEN** a client changes amount, category eligibility or currency
- **THEN** the server rejects invalid data or computes the authorized quote without accepting the supplied amount

#### Scenario: Unapproved or expired period

- **WHEN** selling windows are unresolved, closed or the quote expired
- **THEN** no payable attempt is created

#### Scenario: Eligibility reduction

- **WHEN** an eligible first author qualifies under the approved reduction policy
- **THEN** the server quotes the corresponding student (non-author) period fee after approved eligibility verification; unresolved or unapproved stacking or online precedence yields no affected payable quote

#### Scenario: BRL conversion

- **WHEN** Pix is selected
- **THEN** the server returns final BRL minor units, original EUR, rate metadata and expiry for explicit consent

### Requirement: Durable order lifecycle

Registration SHALL be confirmed only once after independently verified full payment; provider attempts and events MUST be durable and idempotent.

#### Scenario: Concurrent duplicate

- **WHEN** two requests or events target the same order
- **THEN** unique keys and atomic transitions yield one confirmation and no repeated charge initiation

#### Scenario: Late or mismatched payment

- **WHEN** a payment arrives after expiry, with wrong amount or after another method paid
- **THEN** it enters review without duplicate registration or silent loss

#### Scenario: Return page

- **WHEN** the browser returns from checkout
- **THEN** it displays pending until authenticated server state confirms payment

### Requirement: Registration ownership

The backend MUST validate participant inputs and enforce ownership on all personal order operations.

#### Scenario: Cross-order access

- **WHEN** a user supplies another registration ID without valid scoped authorization
- **THEN** no data or mutation is available

#### Scenario: Provider failure

- **WHEN** session creation fails or times out
- **THEN** the attempt remains recoverable and retry reconciles before any new charge
