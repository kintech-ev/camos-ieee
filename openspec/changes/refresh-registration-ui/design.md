## Context

Repository inspected at HEAD e7937f5e6e25944f948ef7f3a0a8f034a10049d3. Existing venue page uses BaseLayout, PageHero, SidebarPanel and registration-grid/card classes. src/content.ts re-exports registrationTiers/statusFacts from src/content-strings.ts; preserve that facade and single source. Keep Astro static, existing navigation, hero and footer, /camos-ieee base and dev-only /design-system.

## Goals / Non-Goals

- Goals: original registration layout inspired by the submitted visual hierarchy; five categories, four fee periods, legible dates, accessible status; reusable components only when justified.
- Non-goals: pixel-copy, red restyle of whole site, React, payment or registration submission, speculative conference policy.

## Decisions

1. Before implementation run a focused pricing-card UX search and applicable stack guidance; reconcile against docs/CONSTITUTION.md and existing tokens. Record findings in implementation review. The screenshot is inspiration only: centered headline/status, cards, compact important-dates panel; use existing navy/blue, restrained surfaces, typography and spacing. Five cards in a balanced responsive grid (e.g. three plus two on desktop, two columns when space permits), one column on narrow screens. Do not invent Popular/Premium badges.
2. Fee schedule input (EUR; integer cents in data, formatted in English consistently):

| Category             | Super early bird | Early bird | Late | On-site |
| -------------------- | ---------------: | ---------: | ---: | ------: |
| Full author          |              400 |        450 |  560 |     600 |
| Full student author  |              400 |        450 |  560 |     600 |
| Full regular         |              400 |        450 |  560 |     600 |
| Student (non-author) |              200 |        230 |  285 |     325 |
| Online participation |              200 |        225 |  280 |     300 |

Source: latest user-provided CAMoS 2027 registration poster (image(2).webp), superseding the earlier table. Proposed deadlines: Super early bird until 2027-03-15; Early bird until 2027-05-10; Late until 2027-08-01; On-site 2027-08-02 through 2027-08-06. These dates now align with the confirmed conference dates. Opening date, exact cutoff times, inclusivity and authoritative time zone remain to be approved. Show all proposed fees and deadlines explicitly labelled as subject to organizing committee approval; conference dates are confirmed. No payment CTA activation.

Pricing principles to render: maximum registration fee EUR 600; online participation is 50% of the corresponding full registration fee (all four matrix values match); super-early-bird online registration EUR 200; IEEE publication costs planned to be included in registration fees, subject to sponsorship approval. No guarantee of IEEE sponsorship, IEEE Xplore inclusion or publication.

Eligibility note: women and Ukrainian researchers who are first authors pay the same registration fee as students (non-author) for the applicable period, subject to committee approval. Do not conflate full student authors with non-author students; no additional discount, stacking or online precedence is inferred. No collection of gender, nationality or eligibility proof in this UI-only change. 3. Data model: stable category IDs (author, student-author, regular, student, online), period IDs (super-early-bird, early-bird, late, on-site), integer EUR minor units, schedule approval and registration status separately. Keep provisional values explicit; no duplicated arrays in pages. For UI, display all period amounts without requiring JS; cards and semantic comparison table may share the same data, avoid redundant screen-reader announcements. Important dates display the four proposed periods with a prominent approval disclaimer; distinguish confirmed event dates and unknown opening/cutoff details. Render pricing principles and the first-author reduction as semantic text, not merely an image. No form or fake payment links. 4. Preserve venue and participation sections and sidebar; place registration content near top after breadcrumbs, adapt existing content grid or put pricing in a full-width section within container without changing shell. Update existing design-system exemplar. CSS-only responsive behavior and accessible markup; minimal JS only if justified. Test 320px, 375px, 768px, 1024px, desktop; keyboard, 200% zoom, contrast WCAG 2.2 AA, no page-level horizontal overflow; table scroll region labelled and focusable. 5. Keep registration separate from paper submission. Existing links via withBase(); no new public routes. Use English copy, existing pending vocabulary.

## Risks / Trade-offs

- Proposed schedule: public opening remains pending until written approval; UI can ship safely before that.
- Five categories and four periods may cause crowded cards: use restrained grid and semantic matrix, no duplicated hardcoded price data.
- Existing content guard may enforce obsolete text: change assertions deliberately, retain unrelated facts.

## Migration Plan

Replace the old registration tiers at their canonical implementation point, migrate all consumers and guard assertions, verify no superseded deadlines, amounts, or obsolete Regular Registration period wording; retain Super early bird as a valid new period. No data migration. Revert UI-specific files if necessary.

## Open Questions

Registration Chair must confirm exact windows (including opening, cutoff time zone, inclusivity and on-site window), fee approval, eligibility verification, discount precedence for online/first authors, publication-cost inclusion and hybrid policy. Do not block static design work on unresolved details.
