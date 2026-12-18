# registration-payment-security delta

## ADDED Requirements

### Requirement: Service-binding ingress preserves the participant address for rate limiting

The payment Worker SHALL key its pre-authentication rate limit on the platform client address and, when a first-party Worker calls it through a service binding where that header is absent, on the validated participant address forwarded by the identity Worker. A forwarded value MUST NOT override the platform header, and an unvalidated value MUST be ignored.

#### Scenario: Participant request reaches the payment Worker through the identity Worker

- **WHEN** the identity Worker forwards an authenticated participant request over the service binding
- **THEN** the payment Worker applies its pre-authentication limit to that participant's validated address rather than one shared bucket

#### Scenario: Platform header present

- **WHEN** a request arrives with a platform client address header
- **THEN** the payment Worker ignores any forwarded address header

#### Scenario: Forwarded value malformed

- **WHEN** the forwarded address is missing or not a valid address
- **THEN** the payment Worker falls back to its shared bucket instead of trusting the value

### Requirement: Scheduled payment work refuses an unregistered cron

Every cron trigger declared by the payment Worker MUST map to a registered background task, and a scheduled invocation with an unknown cron expression MUST fail instead of reporting an empty success.

#### Scenario: Unknown cron entry

- **WHEN** the platform invokes the payment scheduled handler with an unregistered cron expression
- **THEN** the invocation fails

#### Scenario: Disabled task

- **WHEN** a registered task is disabled by its flag
- **THEN** the invocation returns without processing work and without failing
