# participant-access-presentation Specification

## Purpose
Define an accessible, institutionally styled participant access screen that makes sign-in and account creation equally discoverable, explains passwordless email verification, and prioritizes authentication across desktop and narrow viewports.

## Requirements

### Requirement: Segmented account access control
The participant access screen SHALL present Sign in and Create account as equally discoverable segmented tabs.

#### Scenario: Switching access mode
- **WHEN** a participant activates the Sign in or Create account tab
- **THEN** the selected tab is marked selected, the heading and explanatory copy reflect the chosen mode, and the other tab is not marked selected

#### Scenario: Keyboard operation
- **WHEN** focus is on the access tabs and the participant uses Left, Right, Home or End
- **THEN** the corresponding tab becomes selected and receives focus

### Requirement: Passwordless email explanation
The email authentication form SHALL explain that verification uses a one-time email code without a password.

#### Scenario: Email form guidance
- **WHEN** a participant views the email form
- **THEN** helper text associated with the email field explains that a six-digit code is sent and no password is required

### Requirement: Account creation distinction
The Create account mode SHALL distinguish creating a participant account from conference registration.

#### Scenario: Register mode copy
- **WHEN** the participant selects Create account
- **THEN** the explanatory copy states that creating an account is separate from conference registration

### Requirement: Responsive institutional layout
The access screen SHALL use a restrained two-column composition with the form prioritized on narrow screens.

#### Scenario: Desktop composition
- **WHEN** the screen renders on a wide viewport
- **THEN** the conference presentation occupies approximately 45% and the authentication workspace approximately 55% of a centered card

#### Scenario: Narrow viewport
- **WHEN** the screen renders on a narrow viewport
- **THEN** the authentication form appears before the conference image and no horizontal overflow occurs

#### Scenario: Restrained staging notice
- **WHEN** the staging environment notice renders
- **THEN** it remains present with reduced visual emphasis below the authentication content
