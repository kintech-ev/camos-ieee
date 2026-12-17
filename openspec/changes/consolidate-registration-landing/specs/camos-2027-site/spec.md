## ADDED Requirements

### Requirement: Single public registration landing

The site SHALL present registration categories, fees, proposed schedule and registration guidance only on the public `/venue-registration` route. The development-only `/registration-preview` route SHALL act as a prototype entry for synthetic participant and staff flows and SHALL NOT duplicate the public registration landing content.

#### Scenario: Visitor opens the public registration route

- **WHEN** a visitor opens `/venue-registration`
- **THEN** the page shows the canonical categories with descriptions, the fee schedule, the proposed dates and the registration guidance from the content module

#### Scenario: Developer opens the local prototype entry

- **WHEN** a developer opens `/registration-preview` in local development
- **THEN** the page presents the prototype entry and links to the public `/venue-registration` route instead of repeating the categories, fee table, dates or guidance

#### Scenario: Production build

- **WHEN** the site is built for production
- **THEN** the prototype entry route is absent and the public registration content remains available on `/venue-registration`
