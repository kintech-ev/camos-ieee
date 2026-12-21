# local-appwrite-connectivity Specification

## Purpose

Define local Appwrite connectivity without adding requests to the public site.

## Requirements

### Requirement: Local Appwrite client configuration
The project SHALL provide an Appwrite Web SDK client configured with the
owner-supplied test project ID and endpoint.

#### Scenario: Local development starts
- **WHEN** a developer starts the Astro development server using `npm run dev`
- **THEN** the client SHALL issue one Appwrite ping and report its result

#### Scenario: Appwrite is unreachable
- **WHEN** the startup ping fails
- **THEN** the failure SHALL be reported and local site development SHALL continue

#### Scenario: Public site is built
- **WHEN** the institutional site is built or previewed
- **THEN** the build SHALL NOT issue the startup ping or add Appwrite calls to public pages
