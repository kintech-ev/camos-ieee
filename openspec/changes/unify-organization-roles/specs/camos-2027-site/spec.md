## ADDED Requirements

### Requirement: Unified organization roles

Organization SHALL present scientific, administrative and operational roles in one table titled `Scientific, Administrative and Operational Roles`, with Role and Person columns in that order. Scientific areas SHALL appear in the corresponding scientific role labels.

#### Scenario: Visitor reviews the leadership hierarchy

- **WHEN** a visitor opens Organization
- **THEN** General Chairs appear before General Co-Chairs, followed by the Cross-Chair and operational roles, with names and areas from the approved roster
- **AND** operational role labels do not gain an unassigned scientific area

### Requirement: Scientific and cross-area appointments

Organization SHALL display Olga Torstensson without the Lecturer title, include the Women in Engineering Chair, group Dr. Alexandre dos Santos Roque with Dr. Rui Fan as General Co-Chairs of Automation, and add Olaf Krause as Industry Chair of Connectivity between General Co-Chairs of Mobile Systems and Cross-Chair in Cybersecurity. Olaf SHALL NOT be added to the TPC.

#### Scenario: Visitor reviews scientific appointments

- **WHEN** the unified table is displayed
- **THEN** Industry Chair of Connectivity appears after General Co-Chairs of Mobile Systems and before Cross-Chair in Cybersecurity
- **AND** the Women in Engineering Chair follows Registration and Special Session Chair

### Requirement: Regional appointments and vacant role removal

Organization SHALL display Prof. Priscila de Paula Silva as Publicity Chair for North America and TPC member, add Dr. Alfin Hikmaturokhman as Liaison Chair for South Asia and TPC member, and omit the vacant general Publicity Chair and appointment notice.

#### Scenario: Visitor reviews regional appointments

- **WHEN** the unified table is displayed
- **THEN** the North America and South Asia appointments appear with their approved names and titles

### Requirement: Honorary chairs position

Organization SHALL place Honorary Chairs as the final row of the unified roles table, immediately before the independent TPC section, with Prof. Dr. Ricardo Zelenovsky and Prof. Dr. Rafael Timóteo de Sousa Jr. in separate lines of the same Person cell.

#### Scenario: Visitor reviews honorary chairs

- **WHEN** the unified roles table ends
- **THEN** its final row is Honorary Chairs with both approved names in one cell on separate lines

### Requirement: Confirmed venue

Venue & Registration SHALL identify Radisson Blu Resort & Spa, Split at Put Trstenika 19, 21000 Split, Croatia and provide a link to the official hotel website.

#### Scenario: Visitor reviews the confirmed venue

- **WHEN** a visitor opens Venue & Registration
- **THEN** the Venue section displays `Radisson Blu Resort & Spa, Split` and `Put Trstenika 19, 21000 Split, Croatia`
- **AND** it provides the `Official hotel website` link to the hotel's official URL

### Requirement: Independent accessible committee roster

Organization SHALL retain an independent, unnumbered TPC table with a Name column and the approved roster, including Prof. Priscila de Paula Silva once, Dr. Charles Steinmetz once, Dr. Alfin Hikmaturokhman and Dr. Alexandre dos Santos Roque, and excluding Elena and Olaf. Both tables MUST remain readable and keyboard accessible at narrow widths.

#### Scenario: Visitor reads Organization on a mobile screen

- **WHEN** a visitor opens Organization at a 320px or 390px viewport
- **THEN** the two-column roles table wraps its text within the page without horizontal scrolling
- **AND** the TPC remains a separate table
- **AND** the TPC contains twelve members with no duplicate Charles Steinmetz entry
