# CAMoS 2027 Website

Astro website for the International Conference on Connectivity, Automation and Mobile Systems — 2–6 August 2027, Split, Croatia.

## Run locally

Requirements: Node.js 22.23.4 or newer and npm (CI uses Node 22). No environment variables are needed for local development.

```bash
npm ci
npm run dev
```

The site is served at the domain root (`base: '/'` in `astro.config.mjs`), matching the custom-domain publication at https://camos.ieee.org:

| Target           | URL                                 |
| ---------------- | ----------------------------------- |
| Public site      | http://localhost:4321               |
| `/design-system` | http://localhost:4321/design-system |

Legacy `/camos-ieee/...` URLs are rewritten to the root in the local dev server.

On startup, the local development server sends one Appwrite SDK ping to the
owner-supplied test project and logs the result. A failed ping does not block
development. This check is not included in the public site or production
preview, and it does not verify project permissions or authentication.

### Environment reference

[`.env.example`](.env.example) lists the optional site settings and the
configuration and secret names used by the separate Workers. It is an
inventory, not a single configuration file for all services: all entries are
commented out. Configure each Worker and environment separately, with the
least-privilege keys it needs; never put real credentials in the example.
Local Wrangler secrets belong in ignored `.dev.vars` files, while deployed
secrets belong in the approved Cloudflare secret store. Wrangler can load a
root `.env` if no `.dev.vars` exists, so do not put unrelated Worker secrets in
one shared file. `npm run appwrite:schema` and `npm run appwrite:apply` read
their settings from the process environment and do not automatically load
`.env`.

The Appwrite OTP SMTP credential is configured in Appwrite, not in these
Workers. A successful SDK ping does not provision the database, verify project
isolation, or enable authentication or payments. Production and live payment
activation remain subject to the existing approvals and qualification.

To preview a project-site base path instead (for example after a repository rename), set `PUBLIC_BASE_PATH` to a clean absolute path:

```bash
PUBLIC_BASE_PATH=/camos-ieee npm run dev
```

Then open http://localhost:4321/camos-ieee and http://localhost:4321/camos-ieee/design-system. Unsafe base-path values fail the build.

`/design-system` is dev-only: `astro.config.mjs` removes it from the production build, so it is not served by `npm run preview` or the published site.

Preview the production build:

```bash
npm run build
npm run preview
```

Open the URL printed by `npm run preview` (port 4321 unless busy).

Edit conference facts in `src/content.ts` and validate everything with:

```bash
npm run check
```

The gate includes OpenGrep (`npm run scan:opengrep`) using `scripts/opengrep-rules.yml`. Install OpenGrep 2.1.0 and keep `opengrep` on your `PATH`; the scan script refuses any other version, and CI downloads the pinned Linux binary and verifies its SHA-256 before running the gate. CodeQL also runs on `main` and pull requests through `.github/workflows/codeql.yml`. `npm run codeql:local` analyzes the tracked source tree (including the dense client and test modules) and fails on findings without an approved fingerprint in `.security/codeql-approved-false-positives.json`.

## Commands and commit workflow

Install Node.js 22.23.4 or newer, Git, npm, OpenGrep 2.1.0, the OpenSpec CLI and the CodeQL CLI bundle. Wrangler is installed by `npm ci`. OpenSpec and CodeQL are separate local installations; see [local CI and security setup](docs/LOCAL-CI-AND-SECURITY.md).

| Command                                                                                                                                                                                                        | Purpose                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                                                                                                                                                                                                       | Install locked dependencies.                                                                                                                             |
| `npm run dev`                                                                                                                                                                                                  | Start Astro development server.                                                                                                                          |
| `npm run build` / `npm run preview`                                                                                                                                                                            | Build / preview the static site.                                                                                                                         |
| `npm run check`                                                                                                                                                                                                | Content guard, security and gate-configuration tests, OpenGrep, Astro check/build and site tests.                                                        |
| `npm run ci:local`                                                                                                                                                                                             | Full local gate: OpenSpec, project checks, secrets, whitespace, npm audit, CodeQL, Workers build and Wrangler dry run. `npm audit` needs network access. |
| `npm run codeql:local`                                                                                                                                                                                         | Run local CodeQL security-extended analysis over the tracked source tree.                                                                                |
| `npm run scan:opengrep` / `npm run scan:secrets`                                                                                                                                                               | Run the existing security and secret scans.                                                                                                              |
| `npm run test:security` / `npm run test:site` / `npm run test:gates`                                                                                                                                           | Run security suites / site configuration tests / gate configuration tests.                                                                               |
| `npm run test:payments`, `test:identity`, `test:registration`, `test:portal`, `test:admin`, `test:lifecycle`, `test:operational`, `test:adapters`, `test:scheduled`, `test:keys`, `test:routes`, `test:guards` | Run an individual suite; prefix each with `npm run`.                                                                                                     |
| `npm run identity:build` / `npm run admin:build`                                                                                                                                                               | Build the corresponding sandbox assets.                                                                                                                  |
| `npm run identity:dev`                                                                                                                                                                                         | Run the identity Worker locally on `http://localhost:8788` using ignored `.dev.vars.identity`.                                                           |
| `npm run portal:preview`                                                                                                                                                                                       | Regenerate the offline prototype (`npm run check` fails if `preview/index.html` is stale).                                                               |
| `npm run appwrite:schema`                                                                                                                                                                                      | Print the credential-free Appwrite schema manifest as JSON from process environment settings.                                                                                    |
| `npm run appwrite:apply`                                                                                                                                                                                       | Reconcile the configured Appwrite database, tables, columns and indexes with the generated manifest; prints a plan unless `--apply` is passed.                                    |
| `npm run deploy` / `npm run deploy:cloudflare`                                                                                                                                                                 | Deployment commands; see the deployment section before running.                                                                                          |
| `node scripts/prune-local-skills.mjs`                                                                                                                                                                          | Preview removal of selected local skills; append `--apply` to remove them.                                                                               |

### Authentication production preparation

The participant and staff Workers are separate from the public-site build.
Production authentication remains disabled and is not qualified for release.
The existing participant email OTP and Google, Microsoft and ORCID flows require
an approved production participant/data Appwrite project, private identity-link
table, email delivery, and separately registered provider clients. Use the same
participant/data project for registrations and administrative data, and a
different Appwrite project for staff identities.

For participant authentication, configure the approved `AUTH_ORIGIN`,
`APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_DATABASE_ID` and
`AUTH_LINK_TABLE_ID` for production. Supply `AUTH_SESSION_KEY`, `AUTH_ROW_KEY`
and `AUTH_RATE_SECRET` through the approved secret process. For each selected
provider configure its client ID and secret; Microsoft also requires
`MICROSOFT_TENANT`. Register the exact approved HTTPS callbacks
`/api/auth/callback/google`, `/api/auth/callback/microsoft` or
`/api/auth/callback/orcid` on the participant origin. Production ORCID uses
`ORCID_ENV=public`; sandbox can use `sandbox` or separately authorized `public`
credentials. A provider client or Appwrite key cannot be identified as
production merely from its opaque value: verify its provenance and permissions
in the respective service.

The public site stays on GitHub Pages at `https://camos.ieee.org`; GitHub Pages
cannot serve OAuth callbacks, API routes or webhooks. Run the participant
identity Worker on its own exact origin. For local sandbox testing, build the
staging assets with `npm run identity:build`, configure the ignored
`.dev.vars.identity` file for `http://localhost:8788`, and run
`npm run identity:dev`.
Register the exact callbacks
`http://localhost:8788/api/auth/callback/{google,microsoft,orcid}` with the
selected providers when they accept localhost callbacks. Sandbox accepts HTTP
only for exact loopback origins (`localhost`, `127.0.0.1` or `[::1]`);
production requires HTTPS. The sandbox
configuration exposes `https://camos-identity-sandbox.lpds-cb4.workers.dev`
through `workers_dev`; set `AUTH_ORIGIN` to the deployed origin, register the
matching HTTPS callbacks, provide the Appwrite settings and secrets through the
approved process, and keep `AUTH_ENABLED` disabled until the sandbox is ready
to qualify. The production environment remains `workers_dev: false` with
authentication disabled. Link the public Pages site to an approved HTTPS
identity origin only after sandbox qualification by setting
`PUBLIC_PARTICIPANT_AUTH_ENABLED=true` and
`PUBLIC_PARTICIPANT_AUTH_ORIGIN=<origin>` in the Pages build; do not place
`/api/auth/*` or callback routes on `camos.ieee.org`. An IEEE-controlled
subdomain such as `auth.camos.ieee.org` can replace the workers.dev origin
later if IEEE DNS delegates it to the Worker.

For staff authentication, configure distinct HTTPS `ADMIN_ORIGIN` and
`PARTICIPANT_ORIGIN`, the participant/data project settings, and
`STAFF_APPWRITE_ENDPOINT` and `STAFF_APPWRITE_PROJECT_ID`. The staff project ID
must differ from the participant/data project ID.
Configure `STAFF_AUTH_KEY`, `ADMIN_RATE_SECRET`, and keys required by approved
administrative operations through the secret process. Staff accounts must be
provisioned through trusted Appwrite controls with verified email, TOTP and
explicit server-authorized roles. There is no public staff signup or local
username/password login. Verify actual MFA factors, role revocation, project
isolation and email delivery against the selected Appwrite service.

Do not put secret values in source, command arguments, logs or chat. Wrangler's
`secret put` deploys a new version immediately; use an approved staged secret
workflow and obtain deployment authorization before making remote changes.
Keep `AUTH_ENABLED`, `ADMIN_ENABLED` and dependent production feature flags
false until real-service qualification and owner approval. For rollback, disable
the affected authentication and dependent features first and follow the
approved deployment procedure; reverting code does not revoke external
sessions or undo Appwrite data. See
[`prepare-production-authentication`](openspec/changes/prepare-production-authentication/tasks.md)
for the remaining qualification and approval steps.

### Payment production preparation

Live payments remain disabled and are not release-ready. The payment and identity
Workers require separate, matching production Appwrite configuration; do not reuse
sandbox credentials or data. Production rate-limit bindings are not configured:
an operator must select account-unique namespaces before deployment. Review the
qualification and approval prerequisites in
[`prepare-payment-production`](openspec/changes/prepare-payment-production/tasks.md).

The schema generator is local and credential-free. To redirect valid JSON,
set `APPWRITE_ENV`, `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` and
`APPWRITE_DATABASE_ID`, then use `npm run --silent appwrite:schema`.
To reconcile an existing Appwrite project with that manifest, add
`APPWRITE_API_KEY` for a least-privilege administration key and run
`npm run --silent appwrite:apply`. Without `--apply` it only prints the plan
and makes no changes. `--apply` creates missing databases, tables, columns and
indexes, updates names, permissions, row security, column requirements and
varchar sizes, and replaces mismatched indexes. It never deletes columns or
tables; incompatible type or array changes are reported as conflicts and abort
before any mutation. Extra remote columns or indexes are reported and left
unchanged. Applying to a production project also requires
`--confirm-production`. Never put credentials in the manifest or command line.

For rollback, disable `ENABLE_LIVE_CHECKOUT` before rolling back Worker code.
This stops checkout, capture and refund creation; existing provider evidence must
be preserved and reconciled. Rollback does not reverse provider or Appwrite data.

The payment API uses an Appwrite JWT through the private identity bridge.
`GET /api/v1/registrations/{id}/payment` reads status;
`POST .../payment/create` accepts only `{"provider":"stripe"}` or
`{"provider":"paypal"}`; `POST .../payment/capture` and `POST .../payment/refresh`
accept `{}`. The provider return is not proof of payment. Production capture and
checkout are rejected while `ENABLE_LIVE_CHECKOUT` is false; refund creation is
deferred. Configured reconciliation and pending-refund verification can still
read provider evidence. Sandbox mutations require `ENABLE_SANDBOX_CHECKOUT`.

Before provisioning, review the generated manifest's table IDs, indexes,
row security and private permissions, then independently qualify transactions,
recovery and least-privilege keys against the actual Appwrite version. Set
payment configuration for the isolated project, database and tables, approved
policy version, participant origin and return URL. The identity Worker uses
separate session and row keys; configure its feature-specific keys and tables
only after reviewing their scopes.

The payment Worker requires secret values for `APPWRITE_API_KEY`,
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_ID`,
`PAYPAL_CLIENT_SECRET`, `PAYPAL_MERCHANT_ID` and `PAYPAL_WEBHOOK_ID`.
Use an approved secret-management process; do not put values in source,
arguments, logs or chat. For example, the installed Wrangler accepts
`npx --no-install wrangler secret put STRIPE_SECRET_KEY --config wrangler.payments.jsonc --env production`
and prompts for the value. **This command deploys a new version immediately**;
do not run it before deployment authorization.

Register separately approved sandbox and production HTTPS endpoints at
`/api/v1/webhooks/stripe` and `/api/v1/webhooks/paypal`. Subscribe to the
supported event types in
[`webhooks.mjs`](workers/registration-payment/webhooks.mjs), and verify
signatures, duplicate and out-of-order delivery, alerting and reconciliation
with real provider accounts. Configure Workers Logs and Traces, and monitor
pending receipts, failures and review-required payments without logging secrets.
The checked-in production payment environment lacks `EDGE_LIMIT` and
`ACCOUNT_LIMIT`; choose account-unique production namespaces and configure both
before deploying. Cloudflare rate limits are per location, not strict global
quotas.

Sandbox retains the previously committed `camos-sandbox-v4` idempotency scope.
If the interim `camos-payments-v5` code was ever deployed, reconcile any
in-flight attempts and refunds before switching versions; changing keys can
otherwise repeat a provider mutation.

Packaging can be checked without deploying using `npx --no-install wrangler deploy
--config wrangler.payments.jsonc --env production --dry-run` and the equivalent
command with `wrangler.identity.jsonc`. These checks do not prove external
resources or provider behavior. Complete sandbox end-to-end testing, production
Appwrite and webhook qualification, independent security review and owner
approval before any live activation.

To set up the commit gate once per clone (configures `core.hooksPath` and makes `.githooks/pre-commit` executable):

```bash
npm run hooks:install
```

Stage the intended files, ask the `security-engineer` subagent to review the staged changes and write `.security/pre-commit-review.json`, then commit. The hook checks the staged diff hash, rejects unstaged tracked changes, and runs `npm run ci:local`. Changing the staged diff invalidates the review. The receipt is local and ignored by Git; it is an assertion, not cryptographic proof that an agent performed a review. Skills in `.agents/skills/` are also local and ignored by Git.

The stale-review error is intentional. The receipt records the SHA-256 of
`git diff --cached --binary`; editing or staging anything after the review
changes that hash. The hook then blocks the commit because an approval for the
old diff must not be reused for a different set of files. Resolve it by
finishing the edits, staging the intended files, rerunning the independent
security review for the new staged diff, and regenerating the receipt. Do not
manually update only the hash.

`npm run ci:local` runs on every commit because this repository handles
authentication, personal data and payment workflows. A successful unit test or
build does not by itself validate permissions, secret handling, dependency
risk, provider boundaries, Worker packaging or release configuration. The full
gate validates OpenSpec, security tests, secret scanning, OpenGrep, CodeQL,
dependency advisories, whitespace, Astro and Worker builds, and Wrangler dry
runs. These checks do not publish, deploy or contact payment providers; the
dependency audit and provider-independent dry runs are validation only.

The local hook can be bypassed. Configure branch protection to require the application CI and CodeQL gate checks. Full `security-audit` is a separate six-phase workflow only when explicitly requested. See [SECURITY.md](SECURITY.md) and [local CI guide](docs/LOCAL-CI-AND-SECURITY.md) for false-positive review and setup.

## Spec workflow

Planning and specs are managed with [OpenSpec](https://github.com/Fission-AI/OpenSpec) (`openspec` CLI):

```bash
openspec list                    # active changes and task progress
openspec new change <name>       # scaffold proposal, delta specs, tasks
openspec status --change <name>  # artifact build order
openspec validate --all          # validate specs and changes
openspec archive <name>          # merge deltas into specs and archive
```

Main specs live in `openspec/specs/<capability>/spec.md`; a change's delta specs live in `openspec/changes/<name>/specs/` and never replace the main spec directly. Project constraints for artifacts are in `openspec/config.yaml`.

## Public pages

- `/`
- `/call-for-papers`
- `/organization`
- `/venue-registration`

`/design-system` is an internal implementation reference. It renders under `npm run dev` and is removed from the production build output by `astro.config.mjs`, so it is not reachable on the published site and is absent from public navigation.

## Where is everything?

| Need                                   | Location                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Conference facts                       | `src/content.ts`                                                                                       |
| Routes                                 | `src/pages/`                                                                                           |
| Shared UI                              | `src/components/`                                                                                      |
| Design tokens and CSS                  | `src/styles.css`                                                                                       |
| Web artwork                            | `public/assets/`                                                                                       |
| Product specs                          | `openspec/specs/`                                                                                      |
| Active changes                         | `openspec/changes/`                                                                                    |
| Agent entry point                      | `AGENTS.md`                                                                                            |
| Agent personas                         | `.agents/personas/` (canonical); `.github/agents/` and `.commandcode/agents/` are harness entry points |
| Harness configuration                  | `harness.config.yaml`                                                                                  |
| Design system, deployment and rollback | `docs/CONSTITUTION.md`                                                                                 |
| Model routing                          | `model-routing.yaml`                                                                                   |

## Design reference

Primary requested reference: `https://noms2027.ieee-noms.org/`.

The implementation uses a restrained IEEE/NOMS-style conference information architecture while keeping CAMoS identity, content and site artwork. It does not copy NOMS/IEEE event content or claim IEEE sponsorship.

## GitHub Pages deployment

The site is published to `https://camos.ieee.org/` by `.github/workflows/pages.yml` whenever `main` is updated. `public/CNAME` declares the custom domain, and the Pages build runs at the origin root (`PUBLIC_SITE_URL=https://camos.ieee.org`, `PUBLIC_BASE_PATH=/`); internal links resolve through `src/paths.ts`.

Validate the same gate CI runs:

```bash
npm run check
```

`CI` validates pull requests and non-`main` branch pushes. Publishing happens only through the `Deploy GitHub Pages` workflow and requires the manual checkpoints in [CAMoS deployment documentation](docs/CONSTITUTION.md), which also covers rollback and custom-domain configuration.

`npm run deploy` is an optional local fallback: it runs the same gate, publishes to Cloudflare Workers, pushes `main`, and verifies both hosts. A push to `main` triggers the GitHub Pages workflow. Cloudflare deployment uses `npm run deploy` or `npm run deploy:cloudflare`; the Pages workflow does not deploy to Workers.

## Registration and administration — local design preview

This increment rebuilds the participant registration and administration interface from the original institutional site. It is **not a production registration system**. No account is created, no documents are uploaded, no provider is contacted, no payment is collected and no EasyChair data is accessed. Fictitious accounts and drafts use sessionStorage (same browser tab, including refresh, if supported). No real authentication or authorization is provided.

### Open without installing dependencies

Open `preview/index.html` directly in a browser. The file contains the complete offline prototype, including the conference images and styles. `npm run format` regenerates it after formatting the sources, preserving its CSP hash. After editing the source without formatting, regenerate it with Node 24:

```bash
npm run portal:preview
node scripts/test-portal-preview.mjs
```

`npm run check` (`tests/gate-config.test.mjs`) fails when the embedded client script, stylesheet or CSP hash no longer matches `src/portal/client.js` and `src/styles.css`.

### Astro local development (requires npm dependencies)

```bash
npm ci
npm run dev
```

Open `http://localhost:4321/registration-preview`. The preview is the local-only entry to the synthetic participant and staff flows: `/auth/login`, `/auth/register`, `/auth/verify`, `/register`, `/participant`, `/admin/login`, and `/admin`. Conference registration fees, schedule, categories and registration guidance live only on the public `/venue-registration` page, which links to the prototype in development only. These entries are deliberately excluded from production via static path generation. Do not deploy the standalone preview as a real portal.

- Separate account creation and sign-in with sample ORCID, Google, Microsoft, or email code → five-step conference registration (conditional requirements). Drafts resume only from the same sample account.
- Sample student evidence → admin verification → author match → simulated checkout and receipt.
- Admin dashboard, registration search/filter, review, sample EasyChair import, finance, reports, communications, fee/provider catalogue and staff audit preview.
- Fee and date values are drawn from the institutional content source and remain proposed.

### Test the revised identity flows

- Create a sample account through a provider or email OTP using `new@example.test`.
- Click Continue, choose a registration category, and use Save draft & exit. Sign out and back in with the same method to resume.
- For an empty existing sample account, use `alex@example.test` on Sign in. The six-digit preview code appears on screen; no email is sent.
- Use the separate staff entry on the prototype entry page to review the fictitious administrative dataset. No other participant is shown inside an individual account.

See [identity integration design](docs/IDENTITY-INTEGRATION.md) for production requirements and provider documentation.

### Outstanding gates

Actual OAuth, Appwrite storage, authorized EasyChair import, payment integration, security enforcement, notifications and financial operations require a separate implementation and approval. The DOM-contract tests exercise the synthetic workflow but do not replace real-browser accessibility, responsive visual review, Astro typecheck, or production build qualification.

### Sandbox payment service (v3)

The separate Worker implements Stripe Checkout and PayPal Orders REST adapters behind verified Appwrite JWT ownership checks. It is disabled by default and not deployed, and does not turn the offline UI into a live portal. See [sandbox provisioning](docs/PAYMENT-SANDBOX.md) and [security review](docs/SECURITY-REVIEW-v3.md). Test locally with `npm run test:payments`. ORCID affiliations are editable suggestions; the demo uses sample data.

### V4 security hardening

See [local security review](docs/SECURITY-REVIEW-v4.md). Run `npm run test:security` (no external service credentials required). Full release gate remains `npm run check`. V4 introduces the private payment-event table, lastVerifiedAt and the explicit sandbox Appwrite configuration; provision a fresh isolated sandbox. No live checkout or deployment.

### V5 participant identity

The separate identity Worker implements Appwrite email OTP, confidential ORCID authorization-code exchange and Google/Microsoft OIDC, with explicit first-link email proof, private identity mappings, durable rate limits and secure sessions. Run `npm run identity:build` to generate the real staging UI, then provision per [IDENTITY-SANDBOX.md](docs/IDENTITY-SANDBOX.md). The static v4 preview remains a simulation. No real enrollment, payment or staff authentication is enabled. Run `npm run test:security` for payment, identity and preview tests.

## V6 participant portal — Appwrite registration and Resend

See [REGISTRATION-SANDBOX.md](docs/REGISTRATION-SANDBOX.md) for Resend SMTP, private schema generation, versioned drafts, atomic submission, conditional sandbox quote, Stripe/PayPal server-side binding and optional Resend acknowledgement. No deployment or production activation. Run `npm run test:registration` and `npm run identity:build`. All switches are off by default.

### Restricted staff administration (v7)

Separate disabled-by-default Appwrite staff authentication with email OTP + TOTP, scope-enforced queues, private student PDFs, authorized EasyChair CSV imports, administrative audit and policy-bound quote/hold. Build assets with `npm run admin:build`; run `npm run test:admin`. [Provisioning and limitations](docs/ADMIN-SANDBOX.md) · [v7 security review](docs/SECURITY-REVIEW-v7.md). Do not deploy until all qualification gates pass.

### Registration lifecycle v8 (separate real sandbox Workers)

The offline preview above remains illustrative; the separately built authenticated participant, staff and payment Workers now include additional policy-gated operational flows. See [lifecycle sandbox guide](docs/LIFECYCLE-SANDBOX.md) and [v8 security review](docs/SECURITY-REVIEW-v8.md). New capabilities remain disabled until configured and qualified. Do not use the design preview or enable these services in production without the release gate and sandbox qualification.

### Operational recovery v9

See [operations sandbox guide](docs/OPERATIONS-SANDBOX-v9.md) and [security review v9](docs/SECURITY-REVIEW-v9.md) for partial refunds, terminal unpaid retry, dispute tracking, finance exports, approved restricted account deletion and status-notice outbox. All new switches are off; qualify the non-destructive schema migration and real integrations before enabling.
