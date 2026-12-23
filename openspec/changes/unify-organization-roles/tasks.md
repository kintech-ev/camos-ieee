# Tasks

## 1. Roster and presentation

- [x] 1.1 Add the approved appointments to shared content and verify all existing names and roles remain available.
- [x] 1.2 Render the ordered unified table and independent TPC table, verifying the headings, columns and membership.
- [x] 1.3 Check wrapping, keyboard scrolling and page width at 1440, 390 and 320 pixels, and capture both tables.
- [x] 1.4 Show the scroll hint only when the unified table overflows and verify mobile column proportions without changing desktop or TPC.
- [ ] 1.5 Move scientific areas into Organization role labels, remove the Area column and hint, and verify Olga and Elena's approved roster entries.
- [x] 1.6 Add Dr. Géza Várady as the thirteenth TPC member only, preserving the existing roster.
- [x] 1.7 Display the approved hotel name and full address in the Home hero from shared venue content, preserving city and country references elsewhere.
- [x] 1.9 Add Dr. Sane Yu as Co-Liaison Chair for South Asia immediately after Dr. Alfin Hikmaturokhman, without adding Sane to the TPC.
- [x] 1.10 Correct Tomislav Matic to Tomislav Matić in both existing site occurrences without changing his title or role.
- [x] 1.11 Add Jaqueline Damacena Duarte as Cross-Co-Chair in Cybersecurity immediately after Olga Torstensson and update the Organization role filter; do not add her to the TPC.

## 2. Validation

- [x] 2.1 Run strict OpenSpec validation and `git diff --check`.
- [x] 2.2 Run `npm run check` and `npm run build`.
- [x] 2.3 Run the mobile visual checks and capture Organization at 390 and 320 pixels.
- [ ] 2.4 Verify the two-column table has no horizontal overflow at 320 and 390 pixels and recapture desktop and mobile.
- [ ] 2.5 Update the confirmed venue, remove the repeated TPC eyebrow, and verify all nine approved requests.
- [x] 2.6 Add Dr. Charles Steinmetz to the TPC without displaying his reference email; verify the roster and run the project checks.
- [x] 2.7 Validate the strict OpenSpec delta and run `npm run check` after the TPC and Home venue changes.
- [x] 2.8 Verify Home, Organization and Venue & Registration at 320, 375, 390, 768, 1024 and 1440 pixels. The user manually reviewed the pages in Brave (not the Codex browser) and confirmed readable hotel details, contrast, working buttons and no cuts, overlaps or horizontal overflow; run `npm run check`.
- [x] 2.9 Verify the South Asia liaison order, preserve the 13-member TPC, and run all required content, build, secret, OpenSpec and whitespace checks.
- [x] 2.10 Verify both cross-chair rows render in order, Tomislav's corrected spelling appears in both pages, and the 13-member TPC is unchanged; run all required checks.
