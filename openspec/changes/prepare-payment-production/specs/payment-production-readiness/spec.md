# Spec Delta

## Purpose

Defines the environment, security and qualification contracts required to operate registration payments with Stripe, PayPal and Appwrite in sandbox or production without enabling live charges implicitly.

## ADDED Requirements

### Requirement: Explicit payment mode

The payment service SHALL operate only in an explicitly configured `sandbox` or `production` mode, and Appwrite and payment modes MUST agree.

#### Scenario: Missing or inconsistent environment mode

- **WHEN** a payment request is received with a missing, unsupported or inconsistent payment and Appwrite mode
- **THEN** the service rejects the request before accessing a provider or storing financial evidence

### Requirement: Mode-appropriate Stripe contract

The payment service SHALL use credentials and event evidence that match the configured Stripe mode.

#### Scenario: Sandbox Stripe evidence

- **WHEN** sandbox mode processes a Stripe checkout, charge or webhook
- **THEN** the service requires test credentials and events and objects with `livemode` equal to false

#### Scenario: Production Stripe evidence

- **WHEN** production mode processes a Stripe checkout, charge or webhook
- **THEN** the service requires live credentials and events and objects with `livemode` equal to true

### Requirement: Mode-appropriate PayPal contract

The payment service SHALL select first-party PayPal API and checkout hosts from the configured mode and MUST reject other hosts.

#### Scenario: Sandbox PayPal destination

- **WHEN** sandbox mode creates or verifies a PayPal request
- **THEN** the service uses PayPal sandbox API and checkout hosts

#### Scenario: Production PayPal destination

- **WHEN** production mode creates or verifies a PayPal request
- **THEN** the service uses PayPal live API and checkout hosts

### Requirement: Explicit live activation

Production mode SHALL preserve provider evidence but MUST NOT create, capture or refund a live payment unless live checkout is explicitly enabled for that deployed environment.

#### Scenario: Production deployment with live checkout disabled

- **WHEN** the production payment Worker receives a checkout or capture request while live checkout is disabled
- **THEN** the service rejects the operation without creating or capturing a provider transaction

#### Scenario: Production refund with live checkout disabled

- **WHEN** an authorized refund reaches the production processor while live checkout is disabled
- **THEN** no provider refund is created and the operation remains recoverable for review

### Requirement: Production checkout destination safety

The participant interface SHALL expose a provider checkout URL only after it has passed the same environment-specific Stripe or PayPal destination contract enforced by the server.

#### Scenario: Valid live checkout URL

- **WHEN** production mode returns a Stripe or PayPal checkout URL on an approved live checkout
- **THEN** the participant interface redirects only to the allowlisted first-party provider host

#### Scenario: Invalid or cross-mode checkout URL

- **WHEN** a checkout response contains an invalid, cross-mode or non-provider destination
- **THEN** the interface rejects the URL without navigating

### Requirement: Isolated Appwrite configuration

Sandbox and production Appwrite project identifiers, table identifiers and server credentials SHALL remain separate and MUST not be embedded in committed configuration.

#### Scenario: Production Appwrite configuration is incomplete

- **WHEN** the production Worker lacks required Appwrite project, database, table or server-key configuration
- **THEN** the service fails closed before reading or writing registration or payment data

#### Scenario: Schema output contains no credentials

- **WHEN** an operator generates the production Appwrite schema
- **THEN** the output contains identifiers and schema metadata only and does not contain provider, API-key or service credentials

### Requirement: Production qualification evidence

Live payment activation SHALL require completed provider sandbox end-to-end tests, production environment dry-run validation, Appwrite permission qualification, webhook registration checks and an independent security review.

#### Scenario: Qualification is incomplete

- **WHEN** one or more required qualification checks are missing or failed
- **THEN** live checkout remains disabled and the release is reported as blocked
