# Tasks

## 1. Local release validation

- [x] 1.1 Run `npm install`
- [x] 1.2 Run `npm run check`
- [x] 1.3 Review desktop screenshots at 1440px
- [x] 1.4 Review mobile screenshots at 390px

## 2. Release checklist carried over from Spec Kit

- [x] 2.1 Confirm header and navigation are identical across public routes
- [x] 2.2 Confirm no obsolete CAMoS date remains
- [x] 2.3 Confirm no unapproved registration fee is displayed
- [x] 2.4 Confirm no claim of guaranteed IEEE Xplore publication is present
- [x] 2.5 Confirm `/kintech` redirects to https://www.kintech-ev.de/
- [x] 2.6 Confirm theme colors are semantic and keyboard navigation is usable
- [x] 2.7 Confirm the mobile menu is labelled and reachable, tables stay readable on small screens, and `prefers-reduced-motion` is respected
- [x] 2.8 Confirm the deployment preview before the production route is attached

## 3. Production domain

- [x] 3.1 Verify the production domain connection in GitHub Pages after registrar and DNS setup. GitHub Pages reports `camos.ieee.org` with HTTPS enforcement; DNS resolves to GitHub Pages and the public site returns HTTP 200 (verified 2026-12-19).
