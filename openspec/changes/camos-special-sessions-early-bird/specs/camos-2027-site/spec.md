## ADDED Requirements

### Requirement: Consistent rolling review status

The site SHALL describe rolling review and notification as adopted and present the expected decision timing as an estimate whenever it is given.

#### Scenario: Visitor compares review information across the site

- **WHEN** a visitor reads the review information on Home, Call for Papers or the shared footer
- **THEN** the process is presented consistently and the timing, where stated, is approximate
- **AND** caveats about other unconfirmed dates and requirements remain visible

### Requirement: Special Session proposal contact

Call for Papers SHALL present the approved Call for Special Sessions, including proposal contents and the peer-review statement, at the existing Special Sessions fragment.

#### Scenario: Researcher reads Special Sessions

- **WHEN** a researcher opens Special Sessions
- **THEN** the visitor finds the full call for proposals and a clickable link to the official conference email, and the sidebar link uses the updated title

### Requirement: Full author guidelines

Call for Papers SHALL provide the approved author guidance, including preparation, templates, submission, review and publication, at the existing Author Guidelines fragment.

#### Scenario: Author reads the guidance and finds the template

- **WHEN** an author opens Author Guidelines
- **THEN** the main content shows the official templates and EasyChair links, the approved guidance and review estimate, and the sanitized ZIP download when available
- **AND** the sidebar retains its template links and the same ZIP availability behavior

### Requirement: Super Early Bird email notice

Venue & Registration SHALL display the approved notice after the proposed registration schedule and before pricing principles.

#### Scenario: Author reads the registration schedule

- **WHEN** an author reads the schedule
- **THEN** a success-style notice explains which preliminary information to email and that it can be updated later, and provides a clickable link to the official conference email
- **AND** the existing fees, deadlines, caveats and registration status are preserved

### Requirement: Technical Program Committee roster

Organization SHALL list Technical Program Committee members in a single Name column without numbering.

#### Scenario: Visitor reads the roster at any screen width

- **WHEN** a visitor opens Organization on desktop or mobile
- **THEN** the table fits its container and shows every member in the existing order with the original names and honors

### Requirement: Special Session Chair appointment

Organization SHALL list Dr. Kevin Herman Muraro Gularte as Special Session Chair and retain his Registration Chair appointment.

#### Scenario: Visitor checks the operational roles

- **WHEN** a visitor opens Organization on desktop or mobile
- **THEN** the Administrative and operational roles table shows Dr. Kevin Herman Muraro Gularte once as Registration Chair and once as Special Session Chair, in consecutive rows in that order

### Requirement: Scientific themes sentence punctuation

Home SHALL use commas around the names of the three scientific themes in the introductory sentence.

#### Scenario: Visitor reads the Home introduction

- **WHEN** a visitor reads the sentence introducing the three themes
- **THEN** the approved punctuation appears and the rest of the sentence is preserved

### Requirement: Separate organizer and supporting institutions

Home SHALL display the organizer in its own section immediately above Supporting institutions.

#### Scenario: Visitor reviews institutional roles

- **WHEN** a visitor opens Home
- **THEN** Organizer displays the original organizer logo, Supporting institutions displays the remaining five original logos with centered incomplete rows, and the header continues to identify the organizer
