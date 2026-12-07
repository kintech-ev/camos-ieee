# deployment-delivery delta

## MODIFIED Requirements

### Requirement: Production Branch

The repository MUST treat `main` as the production branch. Publication MUST run only for `refs/heads/main`, including manual dispatches. Any additional development branch MUST be validated and MUST NOT be published.

#### Scenario: Merge publishes

- **WHEN** a validated change is merged into `main`
- **THEN** the publication workflow publishes it to the repository's GitHub Pages site

#### Scenario: Non-main push

- **WHEN** a change is pushed to a branch other than `main`
- **THEN** it is validated and never published

#### Scenario: Manual dispatch on a branch

- **WHEN** the publication workflow is dispatched against a ref other than `main`
- **THEN** neither the build nor the deploy job runs

### Requirement: Security Validation

Validation MUST include automated checks suitable for a static Astro conference website: dependency vulnerability review, secret detection, workflow and configuration review and detection of unsafe repository changes. Secret detection MUST run on every promotion to `main`, MUST NOT print the matched material, and MUST cover common token families beyond a single prefix.

#### Scenario: Dependency vulnerability

- **WHEN** the production dependency audit reports a high severity finding
- **THEN** validation fails and the finding is visible to reviewers

#### Scenario: Committed credential

- **WHEN** validation finds credential material in tracked files
- **THEN** the change is reported as failed before promotion and the workflow output contains only file, line and pattern label

### Requirement: Publication Verification

Publication verification MUST confirm, from the deployed URL, that the public routes remain reachable and that the internal design-system reference is absent from the published artifact. A failed verification MUST fail the workflow instead of reporting a successful release.

#### Scenario: Release verification

- **WHEN** a release is verified
- **THEN** all existing public routes load and `/design-system` returns 404

#### Scenario: Broken published site

- **WHEN** a publication succeeds but a public route is unavailable or the internal reference is reachable
- **THEN** the workflow fails and does not claim a successful release

### Requirement: Documented Operation

The repository MUST document Pages enablement and source selection, required authorization, account-level setup, permissions, branch mappings and protection rules, preview behavior, rollback and retry procedures and the later custom-domain procedure. Documentation references in the repository MUST resolve to files that exist.

#### Scenario: First publication prerequisites

- **WHEN** a release owner prepares the first publication
- **THEN** every required manual authorization and account-level checkpoint is identified and none is represented as completed by repository automation

#### Scenario: Rollback

- **WHEN** a release must be rolled back
- **THEN** the documented procedure restores the last known-good state without changing conference content or requiring a new application build

#### Scenario: Retry after a transient failure

- **WHEN** a publication is retried after a transient failure
- **THEN** the retry needs no conference content change and does not create a second site

#### Scenario: Documentation reference

- **WHEN** a reader follows a repository documentation link for deployment, harness or design-system operation
- **THEN** the target file exists and contains the documented procedure
