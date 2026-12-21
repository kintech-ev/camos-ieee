# registration-presentation Specification

## Purpose

Define the accessible presentation of proposed registration fees, schedules,
eligibility and availability.

## Requirements

### Requirement: Registration information hierarchy
The existing venue route SHALL expose registration status, category cards, a semantic fee comparison and dates while preserving venue and participation information.

#### Scenario: Registration overview
- **WHEN** a visitor opens the venue route
- **THEN** registration status and five distinct categories and four proposed fee periods are discoverable, and venue, support and hybrid information remain available

#### Scenario: Institutional design
- **WHEN** the section renders
- **THEN** it uses CAMoS visual tokens, not the reference branding or unrelated copy

### Requirement: Canonical fee catalogue
The site SHALL render category and period fees from the canonical conference content model in EUR, using integer minor units and distinct category identifiers.

#### Scenario: Supplied fees
- **WHEN** the fee catalogue is rendered
- **THEN** all twenty values match the latest proposed input matrix; full student author, student (non-author) and online participation remain distinct

#### Scenario: Fact update
- **WHEN** one canonical price is updated
- **THEN** every display of that price reflects the same value

### Requirement: Registration schedule integrity
The site SHALL distinguish provisional dates from approved dates and MUST NOT present inconsistent windows as actionable deadlines.

#### Scenario: Unresolved schedule
- **WHEN** the supplied period dates conflict with conference timing or leave an unexplained gap
- **THEN** the public schedule is marked pending and disputed dates are not published as deadlines

#### Scenario: Proposed schedule is coherent
- **WHEN** the latest proposed schedule is displayed before committee approval
- **THEN** all four proposed dates appear with explicit approval-pending wording, separately from the confirmed event dates, and no payment is enabled

#### Scenario: Approved schedule
- **WHEN** the organizing authority confirms a complete schedule
- **THEN** the displayed dates reflect that approved content without activating payment

### Requirement: Pricing principles and eligibility disclosures
The site SHALL present the proposed fee cap, online pricing relationship, super early bird online price, conditional publication-cost inclusion, and first-author reduction from canonical conference content.

#### Scenario: Pricing principles displayed
- **WHEN** a visitor reads the fees
- **THEN** the maximum fee, online fee relationship and super early bird online fee match the canonical catalogue, and IEEE publication costs are explicitly conditional on sponsorship approval without implying guaranteed publication

#### Scenario: First-author reduction displayed
- **WHEN** a visitor reads the proposed eligibility note
- **THEN** women and Ukrainian researchers who are first authors are identified as eligible for the student (non-author) fee for the corresponding period, subject to committee approval, without collecting personal data or promising unapproved stacking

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
