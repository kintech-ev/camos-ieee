# participant-identity delta

## ADDED Requirements

### Requirement: Scheduled identity work fails loudly on configuration drift

Every cron trigger declared by the identity Worker MUST map to a registered background task, the declared event id MUST be present in the Worker's deployed variables, and a scheduled invocation with an unknown task or unconfigured event id MUST fail instead of returning an empty result.

#### Scenario: Unknown cron entry

- **WHEN** the platform invokes the identity scheduled handler with a cron expression that is not registered
- **THEN** the invocation fails instead of reporting success

#### Scenario: Event id missing

- **WHEN** a background task is enabled but the deployed variables omit the event id
- **THEN** the scheduled work fails and the failure is visible in the Worker's scheduled invocation result

#### Scenario: Declared crons and tasks agree

- **WHEN** `wrangler.identity.jsonc` cron triggers are compared with the handler's task map
- **THEN** both sets match exactly and the event id is declared

### Requirement: Identity rate limits protect endpoints without exhausting a shared address

The identity Worker SHALL keep per-endpoint and per-account rate limits as the binding abuse controls, and its shared-address bucket MUST be sized so that a campus or institutional NAT serving the registration surface does not exhaust it during ordinary use.

#### Scenario: Shared campus address

- **WHEN** several participants behind one institutional address load and submit the registration surface within the limit window
- **THEN** the shared-address bucket admits them while each participant remains subject to the per-account limits

#### Scenario: Unauthenticated flood

- **WHEN** one address floods unauthenticated endpoints
- **THEN** the shared-address bucket still rejects traffic above its documented ceiling
