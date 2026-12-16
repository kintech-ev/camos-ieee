## ADDED Requirements

### Requirement: Unified organization roles
Organization SHALL present scientific, administrative and operational roles in one table titled `Scientific, Administrative and Operational Roles`, with Role and Person columns in that order. Scientific areas SHALL appear in the corresponding scientific role labels.

#### Scenario: Visitor reviews the leadership hierarchy
- **WHEN** a visitor opens Organization
- **THEN** General Chairs appear before General Co-Chairs, followed by the Cross-Chair and operational roles, with names and areas from the approved roster
- **AND** operational role labels do not gain an unassigned scientific area

### Requirement: Cross-area and regional appointments
Organization SHALL include the approved cybersecurity Cross-Chair and North America publicity appointment from the conference content source, display Olga Torstensson without the Lecturer title, add the Women in Engineering Chair, display Priscila de Paula Silva with the confirmed `Prof.` title in both the regional publicity role and TPC, add Dr. Alfin Hikmaturokhman as Liaison Chair for South Asia, group Dr. Alexandre dos Santos Roque with Dr. Rui Fan as General Co-Chairs of Automation, add Olaf Krause as Industry Chair of Connectivity before the cybersecurity Cross-Chair without adding him to the TPC, omit the vacant general Publicity Chair and appointment notice, and place Honorary Chairs as the final row before the independent TPC section.

#### Scenario: Visitor reviews appointments
- **WHEN** the unified table is displayed
- **THEN** the Cross-Chair role reads `Cross-Chair in Cybersecurity (All Areas)`, and the Women in Engineering Chair follows Registration and Special Session Chair
- **AND** the final row before the TPC is `Honorary Chairs`, with both approved names in separate lines within one cell
- **AND** the TPC includes Alfin Hikmaturokhman and Alexandre dos Santos Roque among its eleven members

### Requirement: Confirmed venue
Venue & Registration SHALL identify Radisson Blu Resort & Spa, Split at Put Trstenika 19, 21000 Split, Croatia and provide a link to the official hotel website.

### Requirement: Independent accessible committee roster
Organization SHALL retain an independent, unnumbered TPC table with a Name column and the approved roster, including Priscila once and excluding Elena unless separately appointed. Both tables MUST remain readable and keyboard accessible at narrow widths.

#### Scenario: Visitor reads Organization on a mobile screen
- **WHEN** a visitor opens Organization at a 320px or 390px viewport
- **THEN** the two-column roles table wraps its text within the page without horizontal scrolling
- **AND** the TPC remains a separate table
