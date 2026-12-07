## 1. Design and content
- [ ] 1.1 Read ui-ux-pro-max, constitution, design tokens and existing page; run relevant focused design queries and record selected layout/accessibility guidance.
- [ ] 1.2 Define typed fee catalogue, stable IDs, status and pending schedule in canonical content; verify all 12 amounts against the supplied matrix.
- [ ] 1.3 Resolve or explicitly mark disputed dates pending; get Registration Chair approval before publishing actionable deadlines; do not invent dates or eligibility.

## 2. Implement UI
- [ ] 2.1 Refresh existing venue-registration.astro using shared shell, original CAMoS styling, status banner, four category cards, fee matrix and dates panel.
- [ ] 2.2 Preserve venue/support/hybrid sections and separate EasyChair CTA; remove stale tier text from sidebar and other consumers.
- [ ] 2.3 Update src/styles.css and dev-only design-system exemplar; no UI framework, checkout or fake registration controls.
- [ ] 2.4 Update content guard and add regression assertions for matrix, status and old wording.

## 3. Verify
- [ ] 3.1 Test desktop/mobile, keyboard, reduced motion, contrast, semantic table, screen reader labels and 200% zoom.
- [ ] 3.2 Check four public routes, base links, /kintech redirect and excluded design-system output.
- [ ] 3.3 Independent QA and security review; check no collection, external payment links or secret exposure.
- [ ] 3.4 Run openspec validate refresh-registration-ui --strict; resolve any failures.
- [ ] 3.5 Run npm run check; record exit code and evidence; do not mark complete on failure.
