## 1. Design and content

- [x] 1.1 Read ui-ux-pro-max, constitution, design tokens and existing page; run relevant focused design queries and record selected layout/accessibility guidance.
- [x] 1.2 Define typed fee catalogue, stable IDs, status and pending schedule in canonical content; verify all 20 amounts against the supplied matrix.
- [x] 1.3 Display the four supplied proposed deadlines with committee-approval disclaimer; keep confirmed conference dates distinct; obtain approval of actionable selling windows before checkout. Add pricing principles and first-author reduction note without implying confirmed sponsorship or collecting eligibility data.

## 2. Implement UI

- [x] 2.1 Refresh existing venue-registration.astro using shared shell, original CAMoS styling, status banner, five category cards, fee matrix and dates panel.
- [x] 2.2 Preserve venue/support/hybrid sections and separate EasyChair CTA; remove stale tier text from sidebar and other consumers.
- [x] 2.3 Update src/styles.css and dev-only design-system exemplar; no UI framework, checkout or fake registration controls.
- [x] 2.4 Update content guard and add regression assertions for all 20 matrix values, four proposed dates, pricing principles, eligibility note, approval status and superseded wording.

## 3. Verify

- [x] 3.1 Test desktop/mobile, keyboard, reduced motion, contrast, semantic table, screen reader labels and 200% zoom.
- [x] 3.2 Check four public routes, base links, /kintech redirect and excluded design-system output.
- [x] 3.3 Independent QA and security review; check no collection, external payment links or secret exposure.
- [x] 3.4 Run openspec validate refresh-registration-ui --strict; resolve any failures.
- [x] 3.5 Run npm run check; record exit code and evidence; do not mark complete on failure.
