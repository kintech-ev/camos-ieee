# CAMoS 2027 website updates

## MODIFIED Requirements

### Requirement: Content Integrity
The site SHALL NOT reuse superseded conference dates, SHALL NOT claim confirmed IEEE sponsorship or guaranteed IEEE Xplore inclusion, and SHALL NOT invent registration values or final submission deadlines.

#### Scenario: Publication claim
- **WHEN** a visitor reads Conference Model, the publication update in Important Updates, Review and publication, or Publication Status
- **THEN** each location uses the approved conditional IEEE Xplore wording from the conference content source and makes inclusion subject to IEEE Xplore scope and quality requirements

#### Scenario: Registration pricing statement
- **WHEN** a visitor reads Pricing Principles
- **THEN** the publication-cost item shows only the approved sponsorship-conditional sentence and the existing fees, categories and periods are preserved

#### Scenario: KINTECH Journal
- **WHEN** the KINTECH Journal is mentioned
- **THEN** it appears only as a separate publication initiative, not as a CAMoS site section or route

## ADDED Requirements

### Requirement: Supporting Institution Logos
Home SHALL display all seven authorized institutional logos listed in the conference content source, including FERIT, with text alternatives and preserved institutional colors and proportions. The FERIT logo SHALL link to the institution's official website, and the production artifact SHALL include its approved web image.

#### Scenario: Responsive logo section
- **WHEN** a visitor opens Home in development or in the production build
- **THEN** all seven logos appear in a responsive grid with text alternatives and their original colors and proportions, and the FERIT logo links to `https://www.ferit.unios.hr/`

### Requirement: Important Updates
Home SHALL display the approved publication update first, followed by the template announcement only when the ZIP can be downloaded, followed by the existing rolling review and paper submission updates.

#### Scenario: Template is available
- **WHEN** the template ZIP prepared for publication is included as a public asset
- **THEN** Important Updates shows the publication and template updates from the conference content source in that order before the existing rolling review and paper submission updates

#### Scenario: Template is unavailable
- **WHEN** the template ZIP is missing
- **THEN** Home omits the template announcement, and Call for Papers omits the ZIP download link and retains the official templates page link

### Requirement: Conference Contact And Web Chairs
The site SHALL expose the official conference email and show the approved Web Chairs roster in Organization.

#### Scenario: Contact and organization
- **WHEN** a visitor navigates the shared header or visits Organization
- **THEN** the header provides a mail link to the official contact and Organization retains the current Web Chairs alongside the approved addition, using the conference content source

### Requirement: Author Resources and Navigation
Call for Papers SHALL provide the IEEE Conference LaTeX ZIP when available, with the generated SyncTeX entry omitted and all remaining files preserved byte for byte, the official IEEE templates page, and dedicated Author Guidelines and Special Sessions sections. The shared footer SHALL link to Review and publication.

#### Scenario: Author links and pending details
- **WHEN** an author visits Call for Papers
- **THEN** Author Links offers the official templates link and the ZIP prepared for publication if it is available, and both new sections identify details awaiting announcement without adding submission dates, page limits, or requirements

#### Scenario: Footer publication link
- **WHEN** a visitor activates IEEE Xplore submission from a page that uses the shared footer
- **THEN** the browser lands at the Review and publication heading on Call for Papers
