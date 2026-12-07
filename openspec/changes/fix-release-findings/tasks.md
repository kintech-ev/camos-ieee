# Tasks

## 1. Release gate and content source

- [x] 1.1 Add `scripts/check-secrets.mjs` and the `scan:secrets` script
- [x] 1.2 Extend the content guard to reject literal facts in pages and components
- [x] 1.3 Derive city, country, location, short format and organizer URL in `src/content-strings.ts`
- [x] 1.4 Replace literal facts in `BaseLayout`, `HomeHero`, `SiteHeader`, `SiteFooter`, `index`, `call-for-papers` and `venue-registration`

## 2. Visual and accessibility

- [x] 2.1 Point the Connectivity accent at `--blue-600`
- [x] 2.2 Limit notice prose to the reading width
- [x] 2.3 Make the venue page `h1` name the page
- [x] 2.4 Correct the responsive table wording in the design-system page

## 3. Delivery

- [x] 3.1 Guard `workflow_dispatch` to `main` and pin actions by SHA
- [x] 3.2 Run the secret scan and whitespace validation on promotion
- [x] 3.3 Verify published routes and `/design-system` absence after deploy
- [x] 3.4 Fail the build when an internal route survives removal
- [x] 3.5 Repoint README harness, design-system and deployment links

## 4. Verification

- [x] 4.1 `openspec validate --all`
- [x] 4.2 Negative test: literal fact and fake credential are both rejected
- [x] 4.3 `npm run check` passes
- [x] 4.4 Re-check routes, h1, accents, contrast and overflow in the built preview
