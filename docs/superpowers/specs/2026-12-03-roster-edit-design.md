# Roster: edit names and grade levels

## Intent

Board members with roster-edit permission can correct a person's name and record their grade level, so the cohort list stays accurate without removing and re-adding people.

## Goals

- Edit a roster person's name and grade level from the Cohort roster page.
- Record grade level as a standing: Freshman, Sophomore, Junior, Senior, Graduate.
- Every edit is written to the audit log, like the other roster actions.

## Non-goals

- Changing a person's email. It stays read-only. Email is the key for sign-in, roles, applications, votes and the audit log, so changing it would need a migration of all of them. To fix an email, remove the person and add them again.
- Majors and other clubs. Not part of this change; the user chose to limit editing to names and grade levels for now.
- GPA or any other grade data.

## Anti-goals

- Editing someone's roles from the edit form. Roles keep their own controls.
- Letting an edit bypass the roster-edit permission.

## Approaches

1. **Inline row editing (chosen).** Each roster row gets an Edit button that turns the row into a small form: name, grade, and a read-only email. Matches the existing one-line-per-person table and needs no new page.
2. Separate edit page per person. More navigation for a two-field change.
3. Modal dialog. Works, but the table already has a row-level action pattern, so a modal adds a second one.

## Parts

- **Schema:** `roster.grade_level` text, nullable, limited by a check to the five standings. Added with `alter table ... add column if not exists`, so re-running `schema.sql` is safe.
- **Validation (`src/lib/roster.ts`):** `GRADE_LEVELS`, and `cleanRosterEdit`, which trims the name (max 80 characters, may be blank, as today) and accepts a grade level from the list or blank. It rejects an email field outright.
- **API (`PATCH /api/admin/roster?email=`):** requires `roster.edit`, returns 404 if the person isn't on the roster, updates only name and grade, audits the before and after values, and returns the refreshed roster.
- **UI (`RosterManager`):** Grade column; Edit button on roster rows for users with `roster.edit`; inline form with Save and Cancel.

## Left to the builder (my calls)

- Blank name is allowed, matching the paste flow, which falls back to the email for display.
- Grade is optional; new people start with no grade.
- Existing roster rows get a null grade; nothing is backfilled.
