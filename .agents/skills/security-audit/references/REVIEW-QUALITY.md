# Review quality and remediation handoff

## Focused change review

- Identify the exact diff, base revision, untracked scope and dirty state. Review both old and new behavior where available. Do not silently include unrelated private files.
- Map each changed trust boundary to entry points, guards, state transitions, persistence and external adapters. Include unchanged code on the affected path.
- Review negative tests and actual production adapter contracts. Check whether mocks omit arguments, timestamps, authorization or transaction behavior. A green test that only asserts stub behavior is not proof.
- Record each tool command, version, scope, exit code and limitations. Distinguish PASS, FAIL, NOT RUN and BLOCKED. Do not run target-controlled commands outside the mandatory sandbox.
- Triage scanner results against reachable source, existing controls and impact. Keep false-positive explanations specific to the rule and path; never suppress whole classes for convenience. Report secrets by location and type, never value.

## Financial and stateful workflows

For registration, payment, refunds, disputes, account recovery and administrative operations, inspect these defensive invariants:

- Server-authoritative price, currency, eligibility, resource ownership and provider reference; no client-controlled privilege or financial state.
- Explicit legal state transitions, transactional persistence, concurrency control, and consistent handling of retries, stale quotes, duplicate events and partial failures.
- Verified webhook authenticity and event binding; idempotency scoped to the intended operation and resource; no assumptions that providers share identical event semantics.
- Least privilege, reauthentication and independent approval for destructive operations where required; audit evidence before irreversible effects.
- Feature flags must not silently discard important financial events. Verify safe disabled behavior and reconciliation paths.
- Test with dummy identities, synthetic amounts and local fixtures only. External provider behavior not established by source remains needs_validation.

## Remediation handoff

For each verified issue, state the affected boundary, source locations, expected versus observed behavior, smallest effective fix, regression test and remaining external assumptions. Separate security fixes from optional hardening and structural refactoring. Do not modify source unless the user separately authorizes remediation. After authorized changes, re-review the affected path and tests; do not carry forward stale evidence. Preserve intentional API and provider differences unless a behavior change is explicitly approved.

## Final quality check

Confirm that coverage claims match the actual scope, every confirmed record has independent evidence, unresolved facts are visible, and reports agree with validated JSON. A partial or blocked review is not a clean bill of health. Avoid exposing credentials, personal data or operationally sensitive artifacts in reports.
