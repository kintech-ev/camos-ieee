## Context

The Astro site is static and participant authentication uses a separate Worker.
The supplied project is intended only for testing; its provenance and permissions
are not established by its identifier.

## Goals / Non-Goals

- Verify connectivity using the Appwrite Web SDK during local development.
- Keep Appwrite requests and project configuration out of the public site build.
- Do not configure Appwrite identities, secrets, schemas or production resources.

## Decisions

Use a local development startup check with the supplied endpoint and project ID.
Report a failed ping explicitly while allowing the existing offline development
workflow to continue. Keep the existing Worker authentication boundary unchanged.

## Risks / Trade-offs

The ping contacts the specified external service from the developer's machine.
Successful connectivity does not establish project isolation, permissions, or
readiness for authentication.
