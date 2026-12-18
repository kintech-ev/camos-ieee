# Spec Delta

## Purpose

Defines production readiness for staff authentication through the separate, pre-provisioned staff identity system, preserving strong MFA and server-authorized roles without creating local admin passwords.

## ADDED Requirements

### Requirement: Production staff access uses a distinct staff identity project
The staff portal SHALL authenticate only active, verified, pre-provisioned staff accounts from a dedicated Appwrite staff-identity project distinct from the shared participant/data project used for participant identities, provider links, registrations, and admin data. It MUST reject an explicitly configured project-ID collision or missing/non-production declared mode, and MUST NOT provide public signup or a local username/password login.

#### Scenario: Unknown staff identity requests access
- **WHEN** an identity that is not an eligible pre-provisioned staff account requests authentication
- **THEN** the service does not create an account or establish a staff session and does not reveal whether the account exists

#### Scenario: Staff project ID collides with participant/data project
- **WHEN** the staff-identity project ID equals the configured participant/data project ID, or the declared mode is missing, unsupported, or non-production
- **THEN** the staff service rejects the configuration before granting staff access

### Requirement: Production staff authorization requires current MFA and server roles
Every protected production staff request SHALL verify the current staff session, required email and TOTP factors, and server-authorized permissions, and MUST deny access after staff identity or relevant role revocation.

#### Scenario: Staff role is revoked
- **WHEN** a staff account loses a permission required for a protected action
- **THEN** subsequent requests for that action are denied using the current server-side authorization state

#### Scenario: Staff session lacks a required factor
- **WHEN** a production staff session does not contain both required current authentication factors
- **THEN** the session is not accepted for protected staff operations

### Requirement: Production staff access remains disabled until qualified
Production staff authentication and administrative operations SHALL be disabled by default and MUST remain disabled until the actual staff-identity project, its credentials and permissions, approved routing and deployment readiness, owner approval, and independent qualification are externally verified.

#### Scenario: Staff environment is configured without release evidence
- **WHEN** a production staff environment is configured but a required approval or qualification is missing
- **THEN** staff authentication and administrative operations remain disabled

#### Scenario: Staff production activation is approved
- **WHEN** all required production prerequisites are independently evidenced and approved by the authorized owner
- **THEN** an authorized operator may perform the separately approved activation without enabling sandbox staff access or changing participant authorization
