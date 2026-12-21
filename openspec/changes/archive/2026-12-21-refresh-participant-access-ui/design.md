## Context

The identity Worker serves `src/identity/index.html` with `auth.css` and `auth.js` under a strict self-only CSP. The screen previously used a separate dark header, a prominent amber staging notice, a heavily darkened Split photograph and a text link for account creation.

## Goals / Non-Goals

- Goals: equal prominence for Sign in and Create account; clear hierarchy and spacing; accessible segmented control; passwordless email explanation; restrained staging notice; lighter photo overlay; form-first mobile reading order; footer visually connected to the card.
- Non-Goals: changing authentication endpoints, provider labels, session or linking behavior; loading external fonts; altering the public Astro site or `/verify.html` behavior.

## Decisions

1. Use an ARIA tablist with two tabs (`Sign in`, `Create account`) and one tabpanel. Tabs expose `aria-selected`, roving `tabindex` and Left/Right/Home/End keyboard handling. Both modes share the same email and provider entry points.
2. On narrow screens stack the layout as a column and place the workspace before the conference panel with flex `order`, so the form is visible before the image without changing landmark markup or desktop grid placement.
3. Declare the palette tokens from the approved redesign (`#102B3C` navy, `#08638D` primary, `#EAF0F4` surface, `#FFFFFF`, `#526575` muted) in `auth.css`. Serve the repository-bundled Inter variable font from the identity origin (`font-src 'self'`) through the existing asset allowlist and `build-identity.mjs`, with system sans-serif fallbacks. No external font request is made.
4. Express account creation separately from conference registration in the register-mode copy.
5. Keep the staging notice text but move it to a quiet note at the end of the workspace.

## Risks / Trade-offs

- Shared `auth.css` also styles `verify.html`; keep shared layout rules compatible and verify that screen remains usable.
- Contrast of text over the photograph depends on the lower gradient stop; keep the bottom overlay strong enough for white text while leaving the upper image visible.
