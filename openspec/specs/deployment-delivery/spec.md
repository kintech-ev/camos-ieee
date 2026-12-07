# deployment-delivery Specification

## Purpose

Publish the existing CAMoS 2027 static site from GitHub to GitHub Pages with pre-merge validation separated from production publication, a documented local preview, traceable releases, safe rollback, and a later custom-domain attachment path that needs no rebuild or migration.

## Requirements

### Requirement: Validation And Publication Are Separate

The delivery workflow MUST distinguish pre-merge validation from production publication, and production MUST be the only published environment, controlled separately from review.

#### Scenario: Pull request validation

- **WHEN** a pull request targets `main`
- **THEN** the workflow runs the repository release checks and reports a pass or failure on the pull request

#### Scenario: Unmerged change

- **WHEN** a proposed change on a branch or pull request finishes validation
- **THEN** no public deployment is created and the published site is unchanged

#### Scenario: Failed validation blocks promotion

- **WHEN** a pull request's required validation fails
- **THEN** repository policy prevents promotion until the failure is resolved or an explicitly authorized override is used

### Requirement: Production Branch

The repository MUST treat `main` as the production branch. Any additional development branch MUST be validated and MUST NOT be published.

#### Scenario: Merge publishes

- **WHEN** a validated change is merged into `main`
- **THEN** the publication workflow publishes it to the repository's GitHub Pages site

#### Scenario: Non-main push

- **WHEN** a change is pushed to a branch other than `main`
- **THEN** it is validated and never published

### Requirement: Mandatory Quality Gate

`npm run check` MUST be the mandatory application quality gate for pull requests and every promotion to `main`, covering content checks, type and template validation and a production build, without changing the gate's conference-content rules.

#### Scenario: Gate runs on promotion

- **WHEN** the publication workflow starts for `main`
- **THEN** it runs `npm run check` before producing the Pages artifact

#### Scenario: Gate failure stops publication

- **WHEN** `npm run check` fails on `main`
- **THEN** no Pages artifact is deployed and the failure is visible

### Requirement: Security Validation

Validation MUST include automated checks suitable for a static Astro conference website: dependency vulnerability review, secret detection, workflow and configuration review and detection of unsafe repository changes.

#### Scenario: Dependency vulnerability

- **WHEN** the production dependency audit reports a high severity finding
- **THEN** validation fails and the finding is visible to reviewers

#### Scenario: Committed credential

- **WHEN** validation finds credential material in tracked files
- **THEN** the change is reported as failed before promotion

### Requirement: Local Preview

A proposed change MUST be reviewable before publication through a documented local preview procedure that renders the site under the same base path used in production, without depending on a hosted preview environment.

#### Scenario: Preview resolves under the base path

- **WHEN** a reviewer runs the documented preview procedure for a proposed change
- **THEN** every public route renders with internal links, artwork and navigation resolving under the production base path

#### Scenario: Preview without the future domain

- **WHEN** a reviewer opens a preview or published site before a conference domain exists
- **THEN** the public routes render with the existing CAMoS content and identity

### Requirement: Project-Site URL

The published site MUST be served from the repository's GitHub Pages project-site URL derived from the repository owner and name, and MUST remain reachable there until an approved conference domain replaces it.

#### Scenario: Publication before the domain exists

- **WHEN** production is published before an official domain is configured
- **THEN** the site is usable at the GitHub Pages project-site URL with no broken permanent-domain dependency

### Requirement: Base Path Resolution

Because GitHub Pages serves the repository as a project site under a sub-path, the build MUST be configured with that base path, and every internal link, artwork reference, stylesheet, canonical URL and social-preview URL MUST resolve under it.

#### Scenario: Build under the project-site sub-path

- **WHEN** the site is built for the repository's project-site URL
- **THEN** no request escapes to the domain root

#### Scenario: Repository renamed without updating the base path

- **WHEN** the repository is renamed and the configured base path is not updated
- **THEN** the published site is treated as broken and the base-path dependency is reported as the cause

### Requirement: Least-Privilege Publication

Deployment credentials and other sensitive configuration MUST be stored through protected repository secret mechanisms and MUST NOT be committed, generated into tracked build output or printed in workflow output. Publication MUST use the automatically provisioned repository token with least-privilege permissions instead of a stored deployment credential.

#### Scenario: Workflow permissions

- **WHEN** the publication workflow runs
- **THEN** only the pages and identity-token permissions required to deploy are granted

#### Scenario: Fork pull request

- **WHEN** a pull request comes from a fork
- **THEN** it receives validation without deployment permissions

### Requirement: Fail-Closed Workflow

The workflow MUST fail closed: skipped, cancelled, timed-out or failed required validation MUST NOT qualify a change for publication.

#### Scenario: Cancelled validation

- **WHEN** a validation job is cancelled, times out or cannot reach a required service
- **THEN** the change is not treated as successfully validated

#### Scenario: Stale validation

- **WHEN** a pull request is updated while an earlier validation is still running
- **THEN** the latest commit is identifiable and stale work is not published as the current result

### Requirement: Release Traceability And Reporting

The workflow MUST provide actionable status and failure information for validation and publication, and MUST identify the source commit and workflow run for each published release.

#### Scenario: Identify a release

- **WHEN** a reviewer inspects a release
- **THEN** the source commit, validation status, deployment environment and deployment URL are identifiable

#### Scenario: Pages not enabled

- **WHEN** GitHub Pages is not enabled or its source is not set to the workflow
- **THEN** publication fails with an actionable configuration error instead of silently skipping

#### Scenario: Broken published site

- **WHEN** a publication succeeds but the published site is unavailable or missing an existing public route
- **THEN** the workflow reports the failure and does not claim a successful release

### Requirement: Publication Verification

Publication verification MUST confirm that the existing public routes remain reachable and correctly built, and that the internal design-system reference is absent from the published artifact.

#### Scenario: Release verification

- **WHEN** a release is verified
- **THEN** all existing public routes load with no deployment-specific content or visual regression, and `/design-system` output is absent

### Requirement: Domain Attachment Later

The publication setup MUST allow the approved conference domain and the matching `www` hostname to be added later as custom domains without a new application architecture, rebuild or migration, and without changing link or asset references in the application source beyond the documented base-path configuration.

#### Scenario: Attach the domain

- **WHEN** the domain owner provides the approved domain and the release owner completes the documented domain and DNS configuration
- **THEN** the approved domain and its `www` hostname serve the same published site

#### Scenario: Domain absent or unverified

- **WHEN** the future domain is absent, invalid or not yet verified
- **THEN** the GitHub Pages project-site URL remains the supported fallback

### Requirement: Documented Operation

The repository MUST document Pages enablement and source selection, required authorization, account-level setup, permissions, branch mappings and protection rules, preview behavior, rollback and retry procedures and the later custom-domain procedure.

#### Scenario: First publication prerequisites

- **WHEN** a release owner prepares the first publication
- **THEN** every required manual authorization and account-level checkpoint is identified and none is represented as completed by repository automation

#### Scenario: Rollback

- **WHEN** a release must be rolled back
- **THEN** the documented procedure restores the last known-good state without changing conference content or requiring a new application build

#### Scenario: Retry after a transient failure

- **WHEN** a publication is retried after a transient failure
- **THEN** the retry needs no conference content change and does not create a second site

### Requirement: Manual Account Checkpoints

Repository authorization, Pages enablement, Pages source selection, plan or visibility requirements, branch protection, DNS changes and other account-level setup MUST be explicit manual checkpoints. Automation MUST report their prerequisites and MUST NOT claim that they were completed.

#### Scenario: Automation does not claim setup

- **WHEN** a validation or publication workflow runs before manual setup is complete
- **THEN** it reports the missing prerequisite as an actionable step instead of asserting that setup is done

### Requirement: Delivery Scope

The delivery work MUST preserve all existing conference content, public routes, shared architecture, design tokens, accessibility expectations and visual identity, and MUST NOT add unrelated application features or recreate the website specification.

#### Scenario: Delivery change touches the site

- **WHEN** deployment or environment configuration changes
- **THEN** the site's content, routes, design tokens and visual identity stay unchanged

## Assumptions

- The repository is hosted on GitHub and a release owner can administer branch protection, Actions settings and Pages settings.
- GitHub Pages is available for the account, and the repository visibility permits Pages under the organization's plan.
- The repository is not named `<owner>.github.io`, so Pages serves it under a repository-derived sub-path; `main` represents production and a `dev` branch, if used, is validated but never published.
- Review of unmerged changes happens locally and needs neither a permanent custom domain nor a second published site.
- The future production hostnames are chosen and approved before DNS configuration, and DNS access is provided later.
- Environment-specific values are limited to deployment configuration and approved secrets; conference facts stay in `src/content.ts`.

## Edge Cases

- Validation is cancelled, times out or cannot reach a required service; the change is never treated as validated.
- A publication succeeds but the site is unavailable or missing a route; the release is reported as failed.
- Pages is not enabled or the Pages source is a branch instead of the workflow; publication fails with an actionable error.
- The repository is renamed without updating the base path; the site is treated as broken.
- The retained Pages artifact of a known-good release expires; rollback is still completable from source.
- The future domain is absent, invalid or unverified; the project-site URL remains the fallback.
- A documentation-only or file-only change is pushed; the defined validation and publication policy still applies.

## Success Criteria

- SC-001: 100% of pull requests targeting `main` receive the required validation result, including a passing `npm run check`, before merge eligibility is reported.
- SC-002: A reviewer can render any proposed change locally under the production base path with no hosted preview environment.
- SC-003: At least 95% of valid merges to `main` are available at the production GitHub Pages URL within 10 minutes of the merge.
- SC-004: 100% of published pages resolve internal links, artwork, stylesheets, canonical URLs and social-preview URLs under the deployed base path.
- SC-005: 100% of attempted promotions without passing required validation are blocked by repository policy or workflow conditions.
- SC-006: Reviewers can identify the source commit, validation status, deployment environment and deployment URL for 100% of releases.
- SC-007: A release verification pass confirms that all existing public routes load without deployment-specific regressions.
- SC-008: A release owner can attach the future domain without changing application source files beyond the documented base-path configuration and without removing the project-site fallback.
- SC-009: A release owner can identify and complete every manual authorization checkpoint before the first publication.
- SC-010: A controlled rollback restores the last known-good release in under 15 minutes in at least 95% of tested exercises.

## Out of Scope

- Changes to conference content, dates, routes, visual design, information architecture or existing Astro behavior.
- Registration, submissions, authentication, analytics, email, database or other application features.
- Creating, purchasing, registering or verifying an official conference domain.
- A second website, a KINTECH route, or a redesign of the deployment target beyond what GitHub Pages publication requires.
