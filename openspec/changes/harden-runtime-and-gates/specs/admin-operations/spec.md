# admin-operations delta

## ADDED Requirements

### Requirement: Participant contact email requires an explicit permission

The administrative registration projection SHALL expose a participant's contact email only to an actor holding a permission whose purpose is participant contact, or to the paper scope that needs the author address. Reading registration status, attendance or certificates alone MUST NOT reveal the contact email.

#### Scenario: Registration manager reads a registration

- **WHEN** an actor with the registration contact permission opens a registration
- **THEN** the projection includes the participant contact email

#### Scenario: Attendance manager reads a registration

- **WHEN** an actor with only registration, attendance and certificate permissions opens a registration
- **THEN** the projection omits the participant contact email

#### Scenario: Paper scope

- **WHEN** an actor with the paper permission opens the paper scope
- **THEN** the projection includes the author contact email for matching

### Requirement: Administrative rate limits accommodate a shared address

The administrative Worker SHALL keep the per-staff limit as the binding authenticated control, and its shared-address bucket MUST be sized so that a small staff team behind one office address can complete ordinary review work during the limit window.

#### Scenario: Staff team behind one office address

- **WHEN** several staff members behind one office address work through registration review within the limit window
- **THEN** the shared-address bucket admits them while each staff member remains subject to the per-staff limit

#### Scenario: Unauthenticated flood

- **WHEN** one address floods the administrative Worker
- **THEN** the shared-address bucket still rejects traffic above its documented ceiling
