## Context
Repository inspected at HEAD e7937f5e6e25944f948ef7f3a0a8f034a10049d3. Existing venue page uses BaseLayout, PageHero, SidebarPanel and registration-grid/card classes. src/content.ts re-exports registrationTiers/statusFacts from src/content-strings.ts; preserve that facade and single source. Keep Astro static, existing navigation, hero and footer, /camos-ieee base and dev-only /design-system.

## Goals / Non-Goals
- Goals: original registration layout inspired by the submitted visual hierarchy; four categories, three fee periods, legible dates, accessible status; reusable components only when justified.
- Non-goals: pixel-copy, red restyle of whole site, React, payment or registration submission, speculative conference policy.

## Decisions
1. Before implementation consult .agents/skills/ui-ux-pro-max/SKILL.md; run a focused pricing-card UX search and applicable stack guidance; reconcile against docs/CONSTITUTION.md and existing tokens. Record findings in implementation review. The screenshot is inspiration only: centered headline/status, cards, compact important-dates panel; use existing navy/blue, restrained surfaces, typography and spacing. Four cards in 2x2 or four across when space permits, one column on narrow screens. Do not invent Popular/Premium badges.
2. Fee schedule input (EUR; integer cents in data, formatted in English consistently):

| Category | Early bird | Late | On-site |
|---|---:|---:|---:|
| Full author registration | 450 | 560 | 600 |
| Full student author registration | 450 | 560 | 600 |
| Full regular registration | 450 | 560 | 600 |
| Full student registration | 230 | 285 | 325 |

Source: user-provided CAMoS 2027 table. Early bird until 2027-06-02; late until 2027-08-15; on-site from 2027-08-31. **Conflict:** conference takes place August 2–6, 2027; late cutoff and on-site start occur after it; August 16–30 gap unspecified; opening date, inclusive boundary and time zone unconfirmed. Do not silently correct dates or infer selling windows. Show supplied fees with explicit pending schedule/status and omit disputed dates from public deadline displays until approved; preserve raw input in planning, not as authoritative public deadlines. No payment CTA activation. Do not infer reduced online pricing or author/student eligibility.
3. Data model: stable category IDs (author, student-author, regular, student), period IDs (early-bird, late, on-site), integer EUR minor units, schedule approval and registration status separately. Keep provisional values explicit; no duplicated arrays in pages. For UI, display all period amounts without requiring JS; cards and semantic comparison table may share the same data, avoid redundant screen-reader announcements. Important dates use approved content only; pending labels for unresolved dates. No form or fake payment links.
4. Preserve venue and participation sections and sidebar; place registration content near top after breadcrumbs, adapt existing content grid or put pricing in a full-width section within container without changing shell. Update existing design-system exemplar. CSS-only responsive behavior and accessible markup; minimal JS only if justified. Test 320px, 375px, 768px, 1024px, desktop; keyboard, 200% zoom, contrast WCAG 2.2 AA, no page-level horizontal overflow; table scroll region labelled and focusable.
5. Keep registration separate from paper submission. Existing links via withBase(); no new public routes. Use English copy, existing pending vocabulary.

## Risks / Trade-offs
- Conflicting schedule: public opening remains pending until written approval; UI can ship safely before that.
- Four categories and three periods may cause crowded cards: use restrained grid and semantic matrix, no duplicated hardcoded price data.
- Existing content guard may enforce obsolete text: change assertions deliberately, retain unrelated facts.

## Migration Plan
Replace the old registration tiers at their canonical implementation point, migrate all consumers and guard assertions, verify no stale Super Early Bird/Regular period wording. No data migration. Revert UI-specific files if necessary.

## Open Questions
Registration Chair must confirm exact windows (including opening, cutoff time zone, gap, on-site window), approved eligibility, inclusions, hybrid fee policy and public fee approval. Do not block static design work on unresolved details.
