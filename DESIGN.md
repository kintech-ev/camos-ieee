# CAMoS 2027 — Design System

A practical visual standard for the public conference website and related registration interfaces. It governs presentation; OpenSpec and approved product requirements govern behavior and content.

## Authority and precedence

1. Approved requirements and factual content define what the interface must communicate and do.
2. `src/styles.css` is the source of truth for implemented design tokens and component styles.
3. `src/pages/design-system.astro` is the development visual reference, not a guarantee that every example is approved for production. It must not ship in production.
4. This file explains how to apply the system. If these references disagree, follow approved requirements, inspect the implementation, and resolve the discrepancy. Do not create a parallel token or silently treat a prototype as a product requirement.

## Identity and hierarchy

Use a clear academic-conference style: institutional utility bar, masthead, blue primary navigation, photographic hero when useful, content-first pages, contextual side panels, and readable tables. Keep the CAMoS identity. Do not copy IEEE/NOMS branding, logos, or imply affiliation.

Make key information easy to scan: page title, short introduction, section headings, then details. Use one clear primary action per context. Prefer spacing and alignment over decorative containers. Avoid dashboard patterns, glass effects, gratuitous gradients, pill-heavy UI, and competing navigation. Add a visual element only when it improves comprehension or task completion.

## Tokens and components

- Use existing CSS variables for color, type, spacing, borders, and focus states. Do not hard-code a duplicate token or add brand colors without an approved need.
- Use CAMoS blue for primary navigation, links, and primary actions. Connectivity blue, Automation green, and Mobile Systems orange are restrained subject accents, not general status colors.
- Reuse existing buttons, notices, badges, panels, and tables. Status must include text; never rely on color alone.
- Keep form labels visible. Place concise help and validation beside the relevant field. Do not invent prices, deadlines, eligibility, or policy.

## Layout and typography

- Use the existing centered layout (about 1180px maximum). Keep long-form text near 72 characters per line as a guide, not a hard limit.
- Use a sidebar only when it provides relevant help or actions. Stack columns in reading order on narrow screens.
- Use the existing sans-serif stack. Body copy is about 16px; supporting text is normally at least 14px. Reserve 13px for compact labels.
- Keep sentence-case labels, a logical heading hierarchy, and comfortable line-height. Never shrink text to force a layout to fit.

## Accessibility and responsive behavior

- Use semantic landmarks, visible keyboard focus, accessible names, and correctly associated form labels and errors.
- Ensure links are distinguishable without color alone and text/control contrast meets WCAG AA.
- Respect reduced-motion preferences. Aim for interactive targets of at least 24×24 CSS pixels; use larger targets for primary controls. Document an exception when content or platform constraints prevent this.
- Prevent page-level horizontal overflow. Tables remain semantic; put wide tables in a labelled, keyboard-focusable scroll region.
- For UI changes, review keyboard operation, visible focus, contrast, zoom/reflow, and relevant narrow-screen layouts. Record what was checked. Do not claim WCAG conformance from visual review alone.

## Content integrity

Use verified conference facts only. Mark unconfirmed information as planned, pending, or open. IEEE Xplore publication is conditional and must not be promised. Label prototypes as illustrative; never imply that payments, integrations, or other services are live unless they are implemented and approved.

## Change and validation

When adding or changing a pattern, first check whether an existing token or component fits. If a new token or reusable pattern is justified, update `src/styles.css` and the development visual reference, then update this document. Keep these sources aligned; do not document a component that is not implemented.

The tracked offline preview `preview/index.html` embeds `src/portal/client.js` and `src/styles.css` under a hash-pinned CSP. After changing either source, run `npm run portal:preview`; `npm run check` fails when the embedded script, stylesheet or hash is stale.

For visual changes, validate the affected states and viewports, keyboard use, focus, contrast, and responsive behavior when the environment allows. For other changes, run only relevant checks. Report untested items as not tested; do not treat a skipped check as a pass.
