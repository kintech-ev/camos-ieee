## Why

The participant access screen treats account creation as a low-emphasis text link, gives the staging notice visual priority over the form, darkens the Split photograph excessively and separates the footer from the card. The authentication area also lacks an explanation of passwordless email verification.

## What Changes

- Replace the small account-switch link with an accessible segmented control for Sign in and Create account.
- Clarify the sign-in hierarchy and explain the passwordless email verification flow.
- Use a balanced two-column layout (45% conference presentation, 55% authentication) with consistent provider buttons, a lighter photograph overlay and a connected footer.
- Present the form first on narrow screens before the conference image.
- Retain the staging-environment notice with reduced visual emphasis.

## Capabilities

### New Capabilities

- `participant-access-presentation`: accessible presentation of passwordless participant sign-in and account creation.

### Modified Capabilities

None.

## Impact

Affected: `src/identity/index.html`, `src/identity/auth.css`, `src/identity/auth.js`, `tests/registration-ui.test.mjs`, `tests/identity-security.test.mjs`, `scripts/build-identity.mjs`, `workers/identity/index.mjs` and the bundled `Inter/` variable fonts and license. Auth Worker endpoints, provider behavior, sessions, security headers and identity linking are unchanged, except the CSP adds `font-src 'self'` for the bundled local fonts. The `verify.html` screen shares `auth.css` and remains operable. No new dependency, external font request or production activation.
