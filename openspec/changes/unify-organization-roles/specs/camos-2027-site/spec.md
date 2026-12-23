## ADDED Requirements

### Requirement: Unified organization roles
Organization SHALL present scientific, administrative and operational roles in one table titled `Scientific, Administrative and Operational Roles`, with Role and Person columns in that order. Scientific areas SHALL appear in the corresponding scientific role labels.

#### Scenario: Visitor reviews the leadership hierarchy
- **WHEN** a visitor opens Organization
- **THEN** General Chairs appear before General Co-Chairs, followed by the Cross-Chair and operational roles, with names and areas from the approved roster
- **AND** operational role labels do not gain an unassigned scientific area

### Requirement: Scientific appointments
Organization SHALL display Olga Torstensson without the Lecturer title, include the Women in Engineering Chair, group Dr. Alexandre dos Santos Roque with Dr. Rui Fan as General Co-Chairs of Automation, and add Olaf Krause as Industry Chair of Connectivity between General Co-Chairs of Mobile Systems and Cross-Chair in Cybersecurity. Olaf Krause SHALL NOT be added to the TPC.

#### Scenario: Visitor reviews scientific appointments
- **WHEN** the unified table is displayed
- **THEN** Industry Chair of Connectivity appears after General Co-Chairs of Mobile Systems and before Cross-Chair in Cybersecurity
- **AND** the Women in Engineering Chair follows Registration and Special Session Chair

### Requirement: Cybersecurity cross-chair appointments
Organization SHALL display Olga Torstensson as Cross-Chair in Cybersecurity and Jaqueline Damacena Duarte as Cross-Co-Chair in Cybersecurity immediately after Olga. Jaqueline Damacena Duarte SHALL NOT be added to the TPC.

#### Scenario: Visitor reviews cybersecurity cross-chair appointments
- **WHEN** the unified table is displayed
- **THEN** Cross-Chair in Cybersecurity appears immediately before Cross-Co-Chair in Cybersecurity, with Olga Torstensson and Jaqueline Damacena Duarte respectively
- **AND** Jaqueline Damacena Duarte does not appear in the TPC

### Requirement: Local organizer name spelling
Organization and Venue & Registration SHALL spell the Local Organizing Chair's name as Tomislav Matić while preserving the existing title, role, and surrounding content.

#### Scenario: Visitor reads local organizer information
- **WHEN** a visitor views the Organization roster or Venue & Registration local organizer description
- **THEN** the name is written as Tomislav Matić
- **AND** the existing Local Organizing Chairs role and other listed names remain unchanged

### Requirement: Regional appointments and vacant role removal
Organization SHALL display Prof. Priscila de Paula Silva as Publicity Chair for North America and TPC member, retain Dr. Alfin Hikmaturokhman as Liaison Chair for South Asia and TPC member, add Dr. Sane Yu as Co-Liaison Chair for South Asia immediately after Alfin, and omit the vacant general Publicity Chair and appointment notice. Dr. Sane Yu SHALL NOT be added to the TPC.

#### Scenario: Visitor reviews regional appointments
- **WHEN** the unified table is displayed
- **THEN** the North America appointment appears with its approved name and title
- **AND** Dr. Alfin Hikmaturokhman remains Liaison Chair for South Asia and Dr. Sane Yu appears immediately after him as Co-Liaison Chair for South Asia
- **AND** Dr. Sane Yu does not appear in the TPC

### Requirement: Honorary chairs position
Organization SHALL place Honorary Chairs as the final row of the unified roles table, immediately before the independent TPC section, with Prof. Dr. Ricardo Zelenovsky and Prof. Dr. Rafael Timóteo de Sousa Jr. in separate lines of the same Person cell.

#### Scenario: Visitor reviews honorary chairs
- **WHEN** the unified roles table ends
- **THEN** its final row is Honorary Chairs with both approved names in one cell on separate lines

### Requirement: Confirmed venue
Venue & Registration SHALL identify the confirmed hotel using its approved name, full address and official website link. Home SHALL display the same approved hotel name and full address as visible text alongside the conference dates and format. Academic and scientific references SHALL continue to use the city and country without replacing them globally with hotel details.

#### Scenario: Visitor reviews the confirmed venue
- **WHEN** a visitor opens Venue & Registration
- **THEN** the Venue section displays `Radisson Blu Resort & Spa, Split` and `Put Trstenika 19, 21000 Split, Croatia`
- **AND** it provides the `Official hotel website` link to the hotel's official URL

#### Scenario: Visitor locates the hotel from Home
- **WHEN** a visitor opens Home
- **THEN** the hero displays `Radisson Blu Resort & Spa, Split` and `Put Trstenika 19, 21000 Split, Croatia` as readable text alongside the existing dates and conference format
- **AND** academic and scientific location references continue to identify `Split, Croatia`

### Requirement: Independent accessible committee roster
Organization SHALL retain an independent, unnumbered TPC table with a Name column and the approved roster, including Prof. Priscila de Paula Silva once, Dr. Charles Steinmetz once, Dr. Alfin Hikmaturokhman, Dr. Alexandre dos Santos Roque and Dr. Géza Várady, and excluding Elena and Olaf. Both tables MUST remain readable and keyboard accessible at narrow widths.

#### Scenario: Visitor reads Organization on a mobile screen
- **WHEN** a visitor opens Organization at a 320px or 390px viewport
- **THEN** the two-column roles table wraps its text within the page without horizontal scrolling
- **AND** the TPC remains a separate table
- **AND** the TPC contains thirteen members, including Dr. Géza Várady once and no duplicate Charles Steinmetz entry
