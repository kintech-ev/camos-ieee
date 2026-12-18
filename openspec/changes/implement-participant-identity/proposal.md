# Implement participant identity

## Why

Replace simulated sign-in with real provider and Appwrite session contracts, preserving the separation of participant, scientific and administrative systems.

## What changes

- Dedicated private-by-default identity Worker, Appwrite OTP and verified OAuth/OIDC.
- User-confirmed stable identity linking; server-owned mapping; real profile persistence.
- Private staging UI and independent regression checks; no production deployment, staff login or real registration/payment.
