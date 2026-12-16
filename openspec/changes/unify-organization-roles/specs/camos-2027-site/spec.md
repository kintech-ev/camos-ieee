## ADDED Requirements

### Requirement: Unified organization roles
Organization SHALL present scientific, administrative and operational roles in one table titled `Scientific, Administrative and Operational Roles`, with Role, Person and Area columns in that order.

#### Scenario: Visitor reviews the leadership hierarchy
- **WHEN** a visitor opens Organization
- **THEN** General Chairs appear before General Co-Chairs, followed by the Cross-Chair and operational roles, with names and scientific areas from the approved roster
- **AND** roles without an assigned scientific area display an em dash

### Requirement: Cross-area and regional appointments
Organization SHALL include the approved cybersecurity Cross-Chair and North America publicity appointment from the conference content source while retaining the vacant general Publicity Chair.

#### Scenario: Visitor reviews appointments
- **WHEN** the unified table is displayed
- **THEN** the Cross-Chair has All Areas and the regional publicity role has no assigned scientific area

### Requirement: Independent accessible committee roster
Organization SHALL retain an independent, unnumbered TPC table with a Name column and the approved roster, including the new member once. Both tables MUST remain readable and keyboard accessible at narrow widths.

#### Scenario: Visitor uses a narrow screen
- **WHEN** the unified table exceeds the available width
- **THEN** its labelled scroll region permits keyboard access to all columns without page-wide overflow
- **AND** long names wrap and the TPC remains separate

#### Scenario: Visitor needs to scroll the unified table
- **WHEN** the scroll region is narrower than the unified table
- **THEN** it displays the hint `Swipe horizontally to view all columns.` above the table

#### Scenario: Unified table fits its scroll region
- **WHEN** the scroll region can display all three columns without horizontal scrolling
- **THEN** the horizontal scrolling hint is hidden
