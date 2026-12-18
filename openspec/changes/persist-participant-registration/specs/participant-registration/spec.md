## ADDED Requirements

### Requirement: Owner-scoped resumable registration

The service MUST derive the registration from verified Appwrite session and event scope, saving append-only versions in private storage.

#### Scenario: Save and resume

- WHEN an authenticated participant saves a draft and signs in again
- THEN only the owner's current draft is returned

#### Scenario: Stale client

- WHEN two requests try to save or submit the same previous revision
- THEN at most one new revision is committed and the conflict requires reload

### Requirement: Atomic submission and server-quoted payment

The service MUST submit only a validated saved revision with current policy consent during an approved window; no browser-supplied price or approval is accepted.

#### Scenario: Pending requirements

- WHEN a student or author submits
- THEN the applicable independent requirements are pending and no automatic payment is authorized

#### Scenario: Approved automatic category

- WHEN the explicit policy allows the category and quote remains valid
- THEN only the server-derived amount can be sent to the sandbox payment Worker

#### Scenario: Payment return

- WHEN a user returns from hosted checkout
- THEN the portal reads only their own registration and provider-verified financial state, not a query-parameter claim

### Requirement: Resend email

Authentication OTP SHALL remain controlled by Appwrite and be delivered through configured Resend SMTP. Optional submission acknowledgement MUST use fixed, verified contact and idempotent sending.

#### Scenario: Repeated acknowledgement

- WHEN a submitted registration retries an acknowledgement
- THEN the same idempotency key is used within a bounded retry period, and acceptance is not represented as delivery or attendance confirmation
