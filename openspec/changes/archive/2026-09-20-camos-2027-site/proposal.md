# Change: Build the CAMoS 2027 conference website

## Why

CAMoS 2027 needs a public conference website that carries the confirmed event identity and gives authors, participants and organizers the information they need without inventing details that are still open.

## What Changes

- Adds the Astro static site with four public routes and the internal `/design-system` reference.
- Adds `src/content.ts` as the single source of conference facts and `src/styles.css` as the canonical visual system.
- Adds the `/kintech` redirect and the agent harness documentation.
- Migrated from the Spec Kit workflow to OpenSpec; the original specification is kept in this change as `original-spec.md`.

## Out of Scope

- Deployment automation (see `deployment-delivery-workflow`).
- Final validation of the release gate and the production domain (see the `validate-release` change).
- Any IEEE sponsorship or IEEE Xplore guarantee.
