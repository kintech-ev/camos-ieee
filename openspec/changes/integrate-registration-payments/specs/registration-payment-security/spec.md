## ADDED Requirements

### Requirement: Separate secure runtime

All secret-bearing operations MUST execute in a separate backend, never the Pages build or browser.

#### Scenario: Static artifact inspected

- **WHEN** production dist and frontend network requests are inspected
- **THEN** no secret, private provider data, restricted database key or backend code with credentials is present

### Requirement: Defense in depth

The service SHALL enforce HTTPS, input bounds, object authorization, staff MFA and least privilege, rate limits, safe redirects, injection protection, appropriate CSRF and CORS policies.

#### Scenario: Adversarial request

- **WHEN** a caller sends oversized data, injection, unauthorized cross-order access or arbitrary redirect
- **THEN** the service rejects safely without data disclosure or state mutation

#### Scenario: Staff action

- **WHEN** an unauthorized or single unapproved staff member attempts sensitive manual confirmation or beneficiary change
- **THEN** the operation is denied and audited

### Requirement: Privacy and audit

The system MUST minimize personal data, avoid storing card data, redact logs and enforce approved retention, access and deletion policies.

#### Scenario: Payment checkout

- **WHEN** a participant pays via hosted provider
- **THEN** the application never receives or stores PAN/CVV

#### Scenario: Operational incident

- **WHEN** an operator inspects logs
- **THEN** correlation IDs and financial state are available without secrets or unnecessary personal data

### Requirement: Fail-closed release and recovery

Payment methods MUST remain disabled until documented business, compliance, test and security gates pass; each method SHALL have a kill switch and reconciliation shall remain available for existing attempts.

#### Scenario: Missing approval or critical finding

- **WHEN** a required gate is unresolved or high/critical security finding remains
- **THEN** production payment creation is blocked

#### Scenario: Provider outage

- **WHEN** a method is disabled
- **THEN** new attempts stop while existing verification and reconciliation continue

#### Scenario: Recovery

- **WHEN** backend or database failure occurs
- **THEN** backup restore and retry preserve unique financial state and audit history
