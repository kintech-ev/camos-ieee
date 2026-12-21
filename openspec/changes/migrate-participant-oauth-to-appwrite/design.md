# Design

## Context

The identity Worker currently performs Google and Microsoft OAuth directly and
keeps private provider-to-account mappings. Appwrite's OAuth flow creates its
own identities and can attach them to a signed-in account. The installed SDK
lists Google and Microsoft, but not a dedicated ORCID provider. Existing
participant identity and production-readiness changes continue to apply.

## Goals / Non-Goals

**Goals:** Use Appwrite OAuth without changing account ownership, weakening
verified-contact or explicit-consent rules, or changing the portal layout.

**Non-Goals:** Provision external accounts, enable production, replace ORCID
without verified compatibility, or change staff or payment authentication.

## Decisions

- Configure Google and Microsoft credentials in the participant Appwrite
  project, not the Worker. Retain the current ORCID implementation until a
  compatible replacement is verified rather than assuming generic OIDC suffices.
- Validate Appwrite sessions against the correct participant project and
  preserve the existing server authorization boundary. Do not treat a browser
  redirect or provider email as proof of ownership.
- Require verified account ownership and explicit consent before linking.
  Appwrite's native identity behavior and any automatic account association
  must be qualified against this contract before activation. If it cannot meet
  the contract, keep the affected OAuth flow disabled rather than weakening it.
- Reconcile existing private mappings only with verified provider and account
  evidence. Preserve existing registration owner IDs; ambiguous links require
  verified recovery, never an email-only merge.
- Document which settings belong to each Worker and which provider settings
  belong to Appwrite. Keep sandbox and production projects isolated, with
  production disabled until the existing release prerequisites are met.

## Risks / Trade-offs

- [Risk] Native Appwrite linking or email matching conflicts with explicit
  consent. Mitigation: test real sandbox behavior, including the absence of
  unintended persistent identities or sessions; block activation if unsafe.
- [Risk] Existing mappings or sessions cannot be transferred safely.
  Mitigation: characterize the current data and session contracts; fail closed
  and provide a verified recovery path instead of automatically merging.
- [Risk] OAuth redirects, cookie domains or callback origins fail in deployment.
  Mitigation: qualify exact approved origins and real browser behavior in an
  isolated sandbox; fixture tests alone do not prove interoperability.

## Compatibility Blocker

Verified on 2026-12-19 against the installed `appwrite@30.1.0` package
(`types/services/account.d.ts`, `types/models.d.ts` and the compiled ESM
client):

- **Browser-only OAuth entry points.** `Account.createOAuth2Session` targets
  `GET /account/sessions/oauth2/{provider}` and `Account.createOAuth2Token`
  targets `GET /account/tokens/oauth2/{provider}`. The SDK starts both by
  assigning `window.location.href`; it documents no server-side method that
  starts the provider flow or attaches an identity to a Worker-selected
  account.
- **Automatic email association.** `createOAuth2Session` states that, without
  an active Appwrite session, Appwrite looks up an existing user by the
  provider email and attaches the new session to that user, or creates a user
  when none matches. With an active session, it attaches the new session to
  the logged-in account. This conflicts with the requirement that an email
  match alone must not authorize linking, merging or access to existing
  participant data, and with the current flow, which starts OAuth before email
  verification.
- **Post-association token handoff.** `createOAuth2Token` returns `tokenId` and
  `secret` on the success URL; its documentation only states that an active
  Appwrite session attaches the identity before token exchange. It does not
  define no-session association or a way to inspect the provider identity
  before association. A Worker could exchange the token with
  `POST /account/sessions/token`, but that happens after Appwrite has already
  associated the identity.
- **Session cookie boundary.** The browser SDK sends requests with
  `credentials: include` and reads or stores its session under
  `a_session_{project}` (or `a_session_{project}_env_{environment}`) on the
  Appwrite endpoint host. The existing identity Worker keeps its Appwrite
  session secret in a host-only `__Host-camos-session` cookie and sends it
  server-side as `X-Appwrite-Session`. A Worker cannot carry that secret into a
  browser redirect to the Appwrite endpoint or force active-session linking,
  and relying on a cross-origin Appwrite cookie would depend on unqualified
  third-party cookie behavior.
- **Existing mapping continuity.** The private `identity_links` mapping is
  keyed by a digest of `(provider, issuer, subject)` to a server-owned
  `ownerId` (`workers/identity/appwrite.mjs`). The installed SDK exposes
  `listIdentities` and `deleteIdentity` only on the currently logged-in
  Appwrite account, after a session already exists, and `Identity` exposes
  `provider`, `providerUid`, `userId` and `providerEmail`. It documents no
  pre-association lookup or server-key path to attach an identity to an
  existing owner or reconcile a mapping before Appwrite can match by email.
  Cleanup after an email match would not prove pre-consent preservation or
  rollback.
- **ORCID.** The installed SDK's provider list does not include a dedicated
  ORCID provider, so the existing direct ORCID flow remains in place.

**Blocker:** the installed Appwrite OAuth contract cannot currently satisfy
explicit consent, verified-contact ownership and safe identity reconciliation.
Tasks 2.1–2.3 and the corresponding qualification tasks must stay disabled
until a compatible server-mediated contract or verified release of Appwrite
provides pre-association control and a safe handoff. Task 2.4 can preserve and
verify the existing ORCID and portal behavior independently. Re-check the
installed SDK contract before revisiting implementation.

## Migration Plan

Implement and test behind disabled defaults, then qualify an authorized
sandbox using test accounts. Preserve the existing ORCID path and verify
existing account mappings and rollback before enabling any new flow. If
qualification fails, leave the feature disabled; do not activate production or
modify provider state without separate authorization.
