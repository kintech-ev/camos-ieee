# camos-2027-site delta

## MODIFIED Requirements

### Requirement: Single Source of Conference Facts

All editable conference facts SHALL come from `src/content.ts`. Page and component sources SHALL NOT contain literal conference dates, host city or country, event format, organizer name, organizer URL or submission URL; they SHALL read those values from the content module. The release gate SHALL fail when a literal conference fact appears in a page or component source.

#### Scenario: Fact changes once

- **WHEN** a conference fact is edited in `src/content.ts`
- **THEN** every page that shows that fact renders the edited value

#### Scenario: Literal fact in a template

- **WHEN** a page or component source contains a literal conference date, host city, country, format or organizer name
- **THEN** the content guard fails `npm run check` and reports the offending file and token

### Requirement: Semantic Theme Accents

The three scientific themes SHALL use stable semantic accent tokens: Automation green, Mobile Systems orange and Connectivity blue. The Connectivity accent SHALL resolve to the documented Connectivity blue, distinct from the institutional navigation blue.

#### Scenario: Theme identification

- **WHEN** a page presents the scientific themes
- **THEN** each theme keeps its own accent color wherever it appears

#### Scenario: Connectivity is not the navigation blue

- **WHEN** the Connectivity accent is rendered
- **THEN** its color is the documented Connectivity blue rather than the institutional navigation blue

### Requirement: Accessibility

The site SHALL be operable by keyboard, SHALL keep focus visible, SHALL keep readable contrast on every surface, SHALL have one `h1` per page naming the page topic, SHALL keep prose within the documented reading width, and SHALL keep tables readable at every width.

#### Scenario: Keyboard operation

- **WHEN** a visitor navigates with the keyboard only
- **THEN** every interactive control is reachable and shows a visible focus indicator

#### Scenario: Wide tables on small screens

- **WHEN** a table is wider than a small viewport
- **THEN** it stays readable through a labelled, focusable horizontal scroll region

#### Scenario: Page heading

- **WHEN** a visitor opens a public content page
- **THEN** the single `h1` identifies the page topic, not only the host city

#### Scenario: Reduced motion

- **WHEN** the visitor prefers reduced motion
- **THEN** non-essential motion is suppressed
