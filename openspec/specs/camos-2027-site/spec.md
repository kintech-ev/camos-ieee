# camos-2027-site Specification

## Purpose

Deliver the official CAMoS 2027 public website as a real Astro site with an IEEE/NOMS-inspired conference information architecture, while preserving the CAMoS identity and the confirmed conference facts.

## Requirements

### Requirement: Public Routes

The site SHALL serve the four public routes `/`, `/call-for-papers`, `/organization` and `/venue-registration`, and each SHALL render with the shared header and footer.

#### Scenario: Visitor opens a public route

- **WHEN** a visitor requests any of `/`, `/call-for-papers`, `/organization` or `/venue-registration`
- **THEN** the route renders its own content inside the shared header and footer

#### Scenario: Visitor opens an unknown path

- **WHEN** a visitor requests a path that is not a public route
- **THEN** the site responds with the 404 page

### Requirement: Internal Design Reference

The `/design-system` route SHALL render in local development as the canonical visual reference and SHALL be absent from the production build output and from public navigation.

#### Scenario: Local development

- **WHEN** a developer runs `npm run dev` and opens `/design-system`
- **THEN** the design system page renders foundations, layout, components, states, responsive behavior and accessibility rules

#### Scenario: Production build

- **WHEN** the production site is built
- **THEN** no `/design-system` output is present in the build artifact

### Requirement: Single Source of Conference Facts

All editable conference facts SHALL come from `src/content.ts` and SHALL NOT be repeated in page or component source.

#### Scenario: Fact changes once

- **WHEN** a conference fact is edited in `src/content.ts`
- **THEN** every page that shows that fact renders the edited value

### Requirement: Confirmed Conference Content

The site SHALL present the confirmed conference identity: the International Conference on Connectivity, Automation and Mobile Systems (CAMoS), edition 2027, 2–6 August 2027 in Split, Croatia, hybrid participation planned, promoted by KINTECH, with the Automation, Mobile Systems and Connectivity scientific areas.

#### Scenario: Homepage orientation

- **WHEN** a visitor loads the homepage
- **THEN** within one screen the page states what CAMoS is, when and where it happens, and the three scientific themes

#### Scenario: Pending details are marked

- **WHEN** a detail is not yet confirmed, such as venue, final fees or submission deadlines
- **THEN** the site labels it as planned, subject to confirmation, open or to be announced instead of presenting a final value

### Requirement: Institutional Visual Hierarchy

The site SHALL use a dark institutional utility bar, a white CAMoS masthead, a strong blue navigation bar, a large photographic hero, a content plus sidebar pattern for author and administrative pages, compact lists and tables, and a dark institutional footer.

#### Scenario: Conference page structure

- **WHEN** a visitor opens a public content page
- **THEN** the page follows the utility bar, masthead, navigation, page hero, content plus sidebar and dark footer hierarchy

#### Scenario: Decorative patterns are excluded

- **WHEN** a page or component is added or changed
- **THEN** it does not use dashboard visuals, glassmorphism, excessive rounded cards, multiple gradients or decoration without an information function

### Requirement: Navigation Depth And Responsive Behavior

Primary navigation SHALL stay one level deep. On mobile the navigation SHALL collapse to a single labelled Menu control and all content SHALL become single-column.

#### Scenario: Desktop layout

- **WHEN** the site renders on a desktop viewport
- **THEN** the content column is at most approximately 1180 px wide and long-form prose is limited to approximately 72 characters

#### Scenario: Mobile navigation

- **WHEN** the site renders on a mobile viewport
- **THEN** navigation is reachable through one labelled Menu control and the page content is single-column

### Requirement: Semantic Theme Accents

The three scientific themes SHALL use stable semantic accents: Automation green, Mobile Systems orange and Connectivity blue.

#### Scenario: Theme identification

- **WHEN** a page presents the scientific themes
- **THEN** each theme keeps its own accent color wherever it appears

### Requirement: Accessibility

The site SHALL be operable by keyboard, SHALL keep focus visible, SHALL keep readable contrast on every surface, SHALL have one `h1` per page and SHALL keep tables readable at every width.

#### Scenario: Keyboard operation

- **WHEN** a visitor navigates with the keyboard only
- **THEN** every interactive control is reachable and shows a visible focus indicator

#### Scenario: Wide tables on small screens

- **WHEN** a table is wider than a small viewport
- **THEN** it stays readable through a labelled, focusable horizontal scroll region

#### Scenario: Reduced motion

- **WHEN** the visitor prefers reduced motion
- **THEN** non-essential motion is suppressed

### Requirement: Content Integrity

The site SHALL NOT reuse superseded conference dates, SHALL NOT claim confirmed IEEE sponsorship or guaranteed IEEE Xplore inclusion, and SHALL NOT invent registration values or final submission deadlines.

#### Scenario: Publication claim

- **WHEN** a page describes the publication pathway
- **THEN** it states that the planned IEEE Xplore pathway is conditional on required approvals and agreements

#### Scenario: KINTECH Journal

- **WHEN** the KINTECH Journal is mentioned
- **THEN** it appears only as a separate publication initiative, not as a CAMoS site section or route

### Requirement: KINTECH Redirect

The `/kintech` route SHALL redirect to `https://www.kintech-ev.de/`.

#### Scenario: Visitor follows the KINTECH link

- **WHEN** a visitor opens `/kintech`
- **THEN** the browser is sent to `https://www.kintech-ev.de/`

### Requirement: Release Gate

`npm run check` SHALL pass after dependencies are installed, running the content guards, Astro type checking and a production build.

#### Scenario: Release validation

- **WHEN** a contributor runs `npm run check` on a completed change
- **THEN** the content guards, Astro check and production build all succeed

#### Scenario: Stale conference content

- **WHEN** a forbidden or superseded conference token is present in the content sources
- **THEN** the content guard fails the check and names the offending token
