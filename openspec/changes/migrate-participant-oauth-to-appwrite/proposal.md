# Proposal

## Why

Participant Google and Microsoft OAuth currently runs in the identity Worker.
Use Appwrite's OAuth integration instead while preserving the existing account
ownership, explicit linking and verified-contact guarantees.

## What Changes

- Use the participant/data Appwrite project's Google and Microsoft OAuth
  providers for sandbox authentication and linking.
- Preserve the current ORCID flow until a compatible Appwrite integration is
  independently verified; preserve ORCID affiliation suggestions.
- Preserve the participant portal's layout and existing security contracts,
  including safe migration of existing provider links and sessions.
- Document separate sandbox Worker settings and provider configuration in
  Appwrite, and retain disabled production defaults.

## Capabilities

### New Capabilities

- `participant-appwrite-oauth`: Participant OAuth via Appwrite, existing account
  linkage and safe sandbox qualification.

### Modified Capabilities

None. Existing participant identity requirements are currently in active
changes rather than the main specs; this change adds an implementation-specific
contract without weakening those requirements.

## Impact

The private identity Worker, participant authentication portal and its OAuth
callback surface, Appwrite participant/data project, environment example,
operator instructions and identity tests are affected. Production activation,
provider provisioning, changes to staff identity, payment integrations, and
visual redesign are out of scope.
