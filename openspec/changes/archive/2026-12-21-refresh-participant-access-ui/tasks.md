## 1. Implement

- [x] 1.1 Replace the account-switch link with an accessible segmented tab control and mode copy in `src/identity/index.html` and `src/identity/auth.js`.
- [x] 1.2 Add passwordless email helper text and distinguish account creation from conference registration.
- [x] 1.3 Refresh `src/identity/auth.css` with the approved palette, 45/55 composition, consistent provider buttons, lighter photo overlay, quiet staging notice, connected footer and form-first mobile layout.
- [x] 1.4 Update `tests/registration-ui.test.mjs` presentation assertions.
- [x] 1.5 Bundle the local Inter variable fonts and OFL license into the identity asset build, allowlist the font files in the Worker, permit `font-src 'self'` in the CSP and keep unused Inter files out of git.
- [x] 1.6 Extend `tests/identity-security.test.mjs` to cover font serving, the `font-src 'self'` CSP directive and rejection of unallowlisted files.

## 2. Verify

- [x] 2.1 Run focused identity and registration UI tests.
- [x] 2.2 Validate the OpenSpec change with strict validation.
- [x] 2.3 Run `npm run identity:build` and verify the font assets are copied to `auth-dist/`.
- [x] 2.4 Run `npm run check`.
