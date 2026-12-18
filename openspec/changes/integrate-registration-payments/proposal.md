# Sandbox registration payments

## Why

Support conference payments through Stripe and PayPal only, keeping scientific decisions, eligibility and payment evidence independent.

## What changes

- Separate disabled-by-default sandbox Worker; Stripe hosted Checkout and PayPal Orders v2.
- Appwrite-authenticated owner access, approved server quotes and verified provider evidence.
- No live activation, other payment gateways or additional database engine in this increment.

## Impact

Registration, payment and identity contracts; participant checkout, finance reconciliation, sandbox configuration and tests. Production remains subject to approval and qualification.
