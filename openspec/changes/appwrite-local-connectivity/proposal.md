# Local Appwrite connectivity

## Why

The owner supplied an Appwrite project for local connectivity testing.

## What Changes

- Configure the Appwrite Web SDK for the supplied project.
- Ping Appwrite once when starting the local Astro development server and report
  the result without preventing offline development.
- Keep the institutional site and private Worker deployment behavior unchanged.

## Capabilities

### New Capabilities

- `local-appwrite-connectivity`: Development-only Appwrite client and startup check.

### Modified Capabilities

None.

## Impact

The local development command, its documentation and dependencies change. No
public route, production deployment, authentication flow, schema provisioning,
secret or payment integration is changed.
