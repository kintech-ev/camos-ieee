## ADDED Requirements

### Requirement: Registration information hierarchy

The existing venue route SHALL expose registration status, category cards, a semantic fee comparison and dates while preserving venue and participation information.

#### Scenario: Registration overview

- **WHEN** a visitor opens the venue route
- **THEN** registration status and four distinct categories are discoverable, and venue, support and hybrid information remain available

#### Scenario: Institutional design

- **WHEN** the section renders
- **THEN** it uses CAMoS visual tokens, not the reference branding or unrelated copy

### Requirement: Canonical fee catalogue

The site SHALL render category and period fees from the canonical conference content model in EUR, using integer minor units and distinct category identifiers.

#### Scenario: Supplied fees

- **WHEN** the fee catalogue is rendered
- **THEN** all twelve values match the approved input matrix and the student-author category is distinct from student

#### Scenario: Fact update

- **WHEN** one canonical price is updated
- **THEN** every display of that price reflects the same value

### Requirement: Registration schedule integrity

The site SHALL distinguish provisional dates from approved dates and MUST NOT present inconsistent windows as actionable deadlines.

#### Scenario: Unresolved schedule

- **WHEN** the supplied period dates conflict with conference timing or leave an unexplained gap
- **THEN** the public schedule is marked pending and disputed dates are not published as deadlines

#### Scenario: Approved schedule

- **WHEN** the organizing authority confirms a complete schedule
- **THEN** the displayed dates reflect that approved content without activating payment

### Requirement: UI-only registration status

The site MUST NOT initiate checkout, collect participant personal information or imply successful registration before payment integration is approved.

#### Scenario: Payment unavailable

- **WHEN** registration is not enabled
- **THEN** a clear non-interactive status explains the unavailability and EasyChair remains a separate paper submission link

### Requirement: Accessible responsive pricing

The pricing presentation SHALL be readable and operable without JavaScript, with semantic table headings, visible focus, accessible status and responsive cards.

#### Scenario: Small viewport

- **WHEN** the visitor uses a narrow screen or zoom
- **THEN** cards stack and the comparison table uses a labelled focusable scroll region without page overflow

#### Scenario: Keyboard and contrast

- **WHEN** the visitor navigates using keyboard or assistive technology
- **THEN** content order, focus and text contrast meet WCAG AA and status is not conveyed by color alone
