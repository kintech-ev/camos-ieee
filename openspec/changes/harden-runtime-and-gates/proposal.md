# Change: Harden runtime limits and release gates

## Why

Independent security and specification reviews of the release found defects that no gate observed: the commit hook is not executable, the local gates drift from the remote ones (OpenGrep version, OpenSpec strictness, whitespace scope, CodeQL suite reference and scope), and several runtime controls are configured but not enforced (an absent deployment variable disables every identity cron, service-binding payment traffic collapses into one rate-limit bucket, a shared office or campus address exhausts a coarse pre-authentication bucket, and participant contact email is exposed to the attendance role).

## What Changes

- `deployment-delivery`: the commit hook installer makes the hook executable; OpenGrep and OpenSpec versions are pinned and asserted; the whitespace gate covers `workers/` and `tests/` locally and remotely; the harness lists every mandatory gate; the CodeQL gate analyzes the tracked source tree, including dense modules, and excludes the generated preview artifact whose sources are analyzed.
- `participant-identity`: scheduled identity work refuses unknown cron entries and fails when the event id is absent; the shared-address identity rate limit is sized so a campus NAT does not exhaust it while per-endpoint and per-account limits still bind.
- `registration-payment-security`: the identity Worker forwards the validated participant address across the service binding and the payment Worker prefers the platform header, so bridged traffic keeps per-client limits; scheduled payment work refuses unknown crons.
- `admin-operations`: participant contact email requires an explicit contact permission; the shared-address administrative rate limit is sized for a shared office while the per-staff limit still binds.

## Affected surfaces

`workers/identity`, `workers/admin`, `workers/registration-payment`, `scripts/`, `package.json`, `harness.config.yaml`, `.github/workflows/`, `wrangler.identity.jsonc`.

## Out of Scope

- No conference fact, fee, date, venue, person or publication claim changes.
- No new dependency, framework, service, route or deployment target.
- No change to authentication, quote binding, payment verification, webhook signature, audit or lease semantics.
- No real Appwrite, Stripe, PayPal or SMTP qualification.
