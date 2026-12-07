## ADDED Requirements

### Requirement: Worker Static Assets Publication

The repository SHALL be able to publish the same static build to Cloudflare Workers Static Assets without changing the GitHub Pages publication.

#### Scenario: Root-based Worker build

- **WHEN** the build runs under Workers Builds with `PUBLIC_SITE_URL` set
- **THEN** internal links, assets and canonical URLs resolve at the zone root, and `/design-system` is absent from the artifact

#### Scenario: Unknown Worker URL

- **WHEN** a Workers build runs without `PUBLIC_SITE_URL`
- **THEN** the build still succeeds with root-relative links, omits canonical and Open Graph URLs, and logs a warning naming the missing build variable

#### Scenario: Pages unaffected

- **WHEN** the GitHub Pages workflow builds with `PUBLIC_BASE_PATH=/<repo>`
- **THEN** the published project-site URLs are unchanged
