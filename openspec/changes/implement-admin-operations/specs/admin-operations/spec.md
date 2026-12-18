## ADDED Requirements

### Requirement: Restricted staff access

The staff portal SHALL require a separate Appwrite project, verified active pre-provisioned staff identity, current email OTP and TOTP factors, and current server-authorized permissions.

#### Scenario: Staff role revoked

- **WHEN** a previously authorized staff account loses its relevant label
- **THEN** subsequent protected requests are denied.

### Requirement: Independent registration review

Student evidence SHALL be private, bounded and human-reviewed. EasyChair imports SHALL be authorized, previewed, matched independently, and immutable as source records.

#### Scenario: Imported author mismatches

- **WHEN** the latest authorized import does not match the verified contact and paper reference
- **THEN** the author requirement cannot be approved.

### Requirement: Financial authorization

A finance quote SHALL originate in the current approved policy and require all applicable requirements; author checkout SHALL also require the newest matched accepted import when enabled. Holds SHALL NOT claim to refund or cancel a payment.

#### Scenario: Updated scientific source

- **WHEN** the latest paper import changes after author quote approval
- **THEN** checkout and capture are denied, and any verified settlement is retained for review.

### Requirement: Auditable changes

Administrative changes SHALL persist audit evidence and corresponding row updates atomically in the isolated sandbox.

#### Scenario: Failed transaction

- **WHEN** an administrative change fails to commit
- **THEN** the operator must reload; the system does not report a successful change.
