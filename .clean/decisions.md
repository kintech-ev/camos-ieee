# Clean-Code Audit Decisions

## 2026-12-18 - Shared reason validation

**Decision**: Place reason normalization and validation in
`workers/validation/reason.mjs`, keeping it independent of Worker-specific
Faults and component exports.

**Context**: Admin and registration-payment validation used identical reason
rules, with additional copies in adjacent administrative and dispute paths.

**Consequences**: Callers retain their existing error codes and Fault behavior;
only the duplicated predicate is shared.

---

## 2026-12-18 - Cohesive identity and CodeQL placement

**Decision**: Move the four identity registration modules beneath
`workers/identity/registration/` and the three CodeQL scripts beneath
`scripts/codeql/`, with imports and package/workflow wiring updated in place.

**Consequences**: Public module behavior is unchanged; all old paths are
mechanically replaced and external test/import paths point to the moved owners.

---

## 2026-12-18 - Deferred portal and cycle extraction

**Decision**: Do not split `src/portal/client.js` or invert the three-Worker
cycle without a proven narrow seam and explicit neutral ownership.

**Context**: The portal has passing browser characterization coverage, but the
file is a coupled IIFE with no independently testable responsibility boundary.
The Worker graph includes cross-imported DB, state, crypto and lifecycle policy,
and no declared architecture determines a neutral owner.

**Consequences**: These two batches remain open blockers rather than speculative
rewrites or new public boundaries.

## 2026-12-18 - Audit scope and baseline

**Decision**: Audit the tracked repository inventory while performing a complete
read pass over the 84 executable JavaScript/TypeScript and test files.

**Context**: The repository contains 603 tracked files, including 353 local-agent
instruction files and 95 OpenSpec files. The executable source and test subset
contains 84 files.

**Alternatives**: A 603-file individual read pass was considered; it was not
performed because this audit request was not paired with enough scope
authorization to treat the local-agent and specification catalogs as code-review
subjects.

**Consequences**: Structural findings are evidence-grounded for source and tests;
documentation/specification defects are not claimed to be exhaustively found.

**Revisit if**: The owner requests a complete documentation/specification audit
or a module-scoped clean-up campaign.

---

## 2026-12-18 - Framework and layering state

**Decision**: Record the project as framework-first/static Astro with no declared
Clean Architecture layering yet.

**Context**: There is no `.clean/architecture.md`, and the audit protocol requires
owner agreement before adding inner-first layer declarations.

**Alternatives**: Infer and declare Astro, Worker, domain, and adapter layers.
That was rejected because the ownership of each cross-Worker concept has not been
approved.

**Consequences**: No boundaries script result is claimed; component cycles remain
architectural evidence only until an intended layering decision exists.

**Revisit if**: The owner approves the dependency direction and module boundaries
for the Astro site and the three Workers.

---

## 2026-12-18 - Shared Worker module placement

**Decision**: Place shared cryptographic, persistence and security primitives in
named `workers/crypto/`, `workers/persistence/` and `workers/security/`
directories instead of a generic `workers/shared/` folder.

**Context**: The structure map identified `workers/shared/` as a junk drawer
after shared leaf modules were extracted during cycle mitigation.

**Alternatives**: Leave the modules in feature folders or keep a generic shared
folder. Both were rejected because they retain unclear ownership or create
structure-less grouping.

**Consequences**: Imports are mechanically relocated and every release gate
passed. The feature-level component cycle remains; resolving it requires
approved boundaries around state, lifecycle, evidence, pricing and
certificate policy.

**Revisit if**: The owner approves architecture declarations or a
dependency-inversion campaign for the remaining Worker feature cycle.

---

## 2026-12-19 - Appwrite schema provisioning boundary

**Decision**: Keep `scripts/appwrite-schema.mjs` credential-free and place
remote reconciliation in `scripts/appwrite-schema-plan.mjs` (pure planner) and
`scripts/appwrite-apply.mjs` (REST executor and CLI), with dry-run as the
default and explicit `--apply`/`--confirm-production` gates.

**Context**: The manifest generator owns the desired schema but must not read
API keys or connect to Appwrite. Provisioning needs drift detection, additive
updates and fail-closed handling for incompatible changes.

**Consequences**: Existing schema tests and output remain unchanged; operators
can preview drift and apply only compatible changes. Extra remote resources and
incompatible column type/array changes are never deleted automatically.

---

## 2026-12-19 - Appwrite native participant OAuth remains blocked

**Decision**: Keep participant Google and Microsoft OAuth on the existing
direct-provider flow and do not implement or enable Appwrite's native OAuth
flow in the identity Worker.

**Context**: Verification of the installed `appwrite@30.1.0` contract showed
that `createOAuth2Session` matches existing users by provider email when there
is no active Appwrite session, both native OAuth endpoints are browser redirect
flows, token association occurs before Worker inspection, and the SDK exposes
identity inspection or deletion only after a session exists. This conflicts
with explicit consent, verified-contact ownership and existing private mapping
continuity.

**Consequences**: The `migrate-participant-oauth-to-appwrite` tasks 2.1–2.3 and
qualification tasks stay blocked and production auth remains disabled. ORCID
and portal behavior stay unchanged; revisit only after re-verifying a compatible
server-mediated Appwrite contract.

---

## Open questions

- Should the `.agents/` and `openspec/` directories be included in a future
  documentation/specification audit with the same read-pass strictness?
