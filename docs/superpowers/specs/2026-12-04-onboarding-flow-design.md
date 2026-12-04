# First-sign-in onboarding flow

## Intent

When a new member opens the hub for the first time, they shouldn't land on a long profile form. They get a calm, full-screen flow that asks **one question at a time**. Their answers fill in the directory profile, and the flow ends with a big **"Welcome to IBESS"** moment before they reach the hub. The board decides which questions are asked, in what order, and how each one is worded, without needing a developer.

Success: a new member finishes in about a minute, the profile shows up in the directory complete, and the whole thing feels polished: smooth motion and no jarring page loads.

## Goals

- A full-screen overlay that shows one question at a time, for new members only, shown once.
- Every answer saves to the member's profile as soon as it is given. A refresh or a return visit resumes where they left off.
- Questions the member already has an answer for are hidden (for example, a grad year the board set). Only questions that would fill something are asked.
- A new **Onboarding** admin page where the board turns questions on or off, reorders them and rewrites their wording.
- A skip setting with three modes, chosen in the **Dev** tab: *skip optional only*, *skip anything*, *skip nothing*.
- Moving between questions: the current question slides out and fades, the next slides in, and a thin progress bar fills along the top. Back plays it in reverse.
- The finale: the landing page's constellation motif gathers around "Welcome to IBESS", then hands off into the hub. It runs about 2.5 s.

## Non-goals

- Admin-written custom questions or new profile fields. The question set is the existing profile fields, nothing more.
- Running the flow again for existing members, or asking only "new" questions to people who already finished.
- Changing My profile, the directory, or member cards.

## Anti-goals (a failure even if it "works")

- Anyone gets permanently stuck. A database error, a failed save or a broken question must never lock a member out of the hub, which matches the existing rule in `src/lib/onboarding.ts`.
- Motion that drops frames, causes layout jumps, or ignores `prefers-reduced-motion`.
- More than one question on screen at once.
- Existing members suddenly see onboarding after the release.

## Constraints from the codebase

- Next.js 15 App Router, React 19, Tailwind 4, Supabase. `framer-motion` is already a dependency and is used for the flow.
- `PUT /api/profile` is a **full replace** of the profile (`cleanProfile` in `src/lib/profile.ts`). Per-question saves send the full current profile with the one field changed. Grad year can only be set by the member while it is empty, which is already enforced server-side.
- The current onboarding is `directory_settings.onboarding_mode` (`nudge` / `required` / `optional`) plus `required_fields`, applied by `OnboardingGate` and the hub layout. `required` redirects to `/hub/profile`.
- `member_profiles.completed_at` is already set on the first profile save, so it can't double as "finished onboarding".
- Existing animations: `Constellation.tsx` (canvas, 60 drifting nodes that link when close) and the `ibess-*` keyframes in `globals.css`.

## Approaches considered

1. **Its own full-screen page** (`/welcome`, outside the hub layout). The hub never loads underneath, and the separation is clean. The handoff to the hub after the finale is a navigation.
2. **Overlay on top of the hub** ← **chosen.** The flow renders inside the hub layout as a full-screen layer. The hub is already loaded underneath, so the finale can dissolve straight into it with no navigation. The cost is that the hub loads behind the flow, and the hub must be made unreachable while the flow is open.
3. **Questions in their own database table.** More flexible if custom questions come later, but more setup and moving parts. The question set is fixed, so it isn't needed now.

## Design

### The questions

There is one question per existing profile field. Each has a fixed key, a default title and help text, and an input control that reuses the existing pieces where it can.

| Key | Fills | Input |
|---|---|---|
| `photo` | headshot | file pick → existing `HeadshotCropper` → `POST /api/profile/photo`. Always has an **Add later** button (in every skip mode) that keeps the Google picture and marks the question seen |
| `grad_year` | class year | year picker (range from `cleanProfile`). Hidden when already set. |
| `majors` | majors, major_other | chip multi-select of `MAJORS`; "Other" reveals a text field |
| `clubs` | clubs | the ranked MaizePages club picker from `ProfileForm` (extracted into a shared component) |
| `field_interests` | field_interests, field_other | chip multi-select of `FIELD_INTERESTS`; "Other" reveals a text field |
| `experiences` | experiences | add one or more internships/jobs (company, role, term); the same rules as the profile form |
| `linkedin` | linkedin_url | single URL field with the existing `LINKEDIN_RE` check |
| `privacy` | show_email, show_linkedin | two toggles; always counts as answered once seen |

"Already answered" uses the same logic as `missingRequired`, **except `photo`**: in the first-run flow it counts as answered only when the member has uploaded a headshot (`has_uploaded_photo`), so Google sign-ins are still asked. For the Require rule and the banner, a Google picture still satisfies `photo` (unchanged), so choosing **Add later** never traps anyone. *(Decided with the user.)* `privacy` has no empty state, so it counts as answered once the flow records it as seen (see Data).

### Admin configuration (new Onboarding page)

- Route `/hub/admin/onboarding`, listed under Board tools. It is gated by `roster.edit`, the same permission that edits onboarding settings today.
- A sortable list (reusing `components/hub/admin/SortableList.tsx`). Each row has an on/off switch, an editable **title** (max 120 chars) and **help text** (max 240 chars), a "Reset to default wording" action, and a badge showing whether the field is **required** (from the existing `required_fields`).
- The existing **Required fields** checkboxes move from the Members-page settings panel to this page, so every onboarding setting lives in one place. The reminder mode (`nudge` / `required` / `optional`) moves here too. See the next section for what it now means.
- **Preview the flow** button: opens the overlay with the admin's own profile as the starting state, shows **every** enabled question, saves nothing, and plays the finale. *(My call: admins need to see their wording and order in motion before members do.)*
- Saving writes through a new `PUT /api/admin/onboarding` endpoint with server-side validation and an `audit(...)` entry, the same pattern as `directory-settings`.

### Skip mode (Dev tab)

- A three-option radio on `/hub/admin/dev` (admins only): **Skip optional only** (default), **Skip anything**, **Skip nothing**.
- *Optional* means "not in `required_fields`".
- **Skip nothing** means every shown question must be answered. Because that can conflict with "never lock anyone out", the escape hatch below still applies.

### Who sees it, and how it relates to the old modes

- New column `member_profiles.onboarded_at timestamptz`. The flow shows when it is null **and** at least one enabled question is unanswered.
- **Migration backfill:** every existing `member_profiles` row gets `onboarded_at = now()`, meaning everyone who has already used the profile. Roster members who have never saved a profile (for example, a freshly loaded cohort) **do** get the flow. The backfill runs only in the same guarded block that adds the column, so re-running `schema.sql` never marks new members as onboarded. *(My call.)* A member whose answers already cover every enabled question is marked onboarded silently, with no flow and no finale.
- When the flow finishes, `POST /api/onboarding/complete` sets `onboarded_at`.
- Old modes: **Remind** (banner) and **Optional** keep governing members who are already onboarded but whose profiles are missing required fields. **Require** no longer redirects to the long form. A required-but-incomplete onboarded member gets the overlay again, showing only the missing required questions with no finale. *(My call: this is how "the flow replaces Require" plays out for existing members.)*
- That Require re-show is **strict** *(decided with the user)*: it asks every missing required field even if the member skipped it before or the board turned that question off, and there is no Skip button. Board members with `roster.edit` still get **Finish later**, and the escape hatch still applies.
- Board members with `roster.edit` are treated like everyone else. They see the flow when new, but always get a "Finish later" link, which matches the rule today that they are never blocked.

### Overlay behaviour

- Rendered by the hub layout (server decides whether to show it, the same way it decides `OnboardingGate` today). It replaces `OnboardingGate` while it's open.
- **Load order** *(decided with the user)*: the overlay paints first and the hub streams in behind it. The layout renders the overlay directly and wraps the sidebar plus `{children}` in a `Suspense` boundary (fallback: nothing visible, since the overlay covers the screen), so the first question doesn't wait on hub page data like calendar events or the member list. By the time the finale lifts, the hub has normally finished loading. If it hasn't, the finale holds on "Welcome to IBESS" for at most ~1.5 s longer, then lifts anyway onto the streaming hub.
- **Hub entrance waits for the reveal** *(decided with the user)*: while the overlay is open, the hub wrapper carries a class (e.g. `onboarding-pending`) that sets `animation-play-state: paused` on `.hub-enter` and `.hub-section`, keeping them at their `from` state. When the overlay starts lifting, the class is removed and the sidebar and page play their normal entrance as part of the reveal. Any `--enter-delay` staggering is kept. With reduced motion, nothing is paused, because there is no entrance to hold.
- The hub content behind it gets the `inert` attribute and `aria-hidden`, so it can't be clicked, focused or read by a screen reader. The overlay is a modal dialog with a focus trap. Esc does **not** close it.
- Layout: centred column (max ~560 px), a progress bar pinned to the top, a large question title, help text, the input, then **Continue** (primary) plus **Back** and **Skip** (when allowed). Enter advances where it's unambiguous.
- Each Continue saves before animating forward. During the save, the button shows a pending state (no spinner under ~300 ms). A failed save keeps the member on the question with a plain error and a retry, and never advances silently.
- **Escape hatch:** if loading or saving fails twice in a row, a "Continue to the hub" link appears. It and **Finish later** close the overlay in client state only. The flow comes back on the next full page load or sign-in, with no stored timestamp. *(My call.)* This keeps the anti-goal intact in every skip mode.

### Motion

- **Between questions:** framer-motion `AnimatePresence` with `mode="wait"`. Going forward, the old question exits by sliding ~40 px left while fading out, and the new one enters from ~40 px right. Back reverses the direction. Roughly 320 ms on a soft ease-out. Only `transform` and `opacity` animate. The progress bar animates `scaleX`.
- **Inside a question:** chips and inputs come in with a short stagger (~30 ms each) on enter only.
- **Finale (~2.5 s):** the questions fade away and a canvas constellation (reusing the drawing helpers from `Constellation.tsx` and `pointer.ts`) streams in and gathers into a loose ring around **"Welcome to IBESS"**, which resolves letter by letter. Then the overlay lifts like the landing page's `ibess-curtain`, revealing the hub, and the hub's held-back `hub-enter` / `hub-section` entrance plays at that moment (see Load order above).
- **Reduced motion:** every transition becomes a ~150 ms opacity fade, and the finale is a single fade of the welcome text, held ~1 s, then the overlay fades out.

### Data and API summary

- `directory_settings` gains:
  - `onboarding_questions jsonb`: an ordered list of `{ key, enabled, title, help }`. It starts empty, which means *defaults*: **all eight questions on**, in the table's order, with default wording, so the feature works on day one. Unknown keys are dropped. Keys missing from a saved list (a question added to the code later) are appended **disabled**. *(My call.)*
  - `onboarding_skip_mode text check in ('optional','any','none') default 'optional'`.
- `member_profiles` gains `onboarded_at timestamptz` (plus the backfill above) and `onboarding_seen text[] default '{}'`. The flow appends a question's key when it is answered **or skipped**, so a refresh doesn't ask a skipped question again and `privacy` counts as answered once seen. A question is shown only when it is enabled, unanswered per `missingRequired`-style checks, and not in `onboarding_seen`.
- Endpoints:
  - `GET/PUT /api/admin/onboarding` (`roster.edit`): questions, required fields, mode.
  - `PUT /api/admin/onboarding/skip-mode` (admins only).
  - `GET /api/onboarding`: the member's remaining questions plus current profile.
  - `POST /api/onboarding/complete`.
  - Answers themselves go through the existing `PUT /api/profile` and photo endpoints.
- Pure logic (which questions to show, skip rules, normalising the admin list) lives in `src/lib/onboarding-flow.ts` with `node --test` coverage, matching the repo's existing test style.

## Left to the builder

- The exact easing curves, durations within the ranges above, and colours/typography, all following the existing hub tokens (`ink`, `mist`, `rule`, `cobalt`, …).
- How the club picker and experience rows are extracted from `ProfileForm` into shared pieces.
- Whether the finale reuses `Constellation.tsx` directly or a lighter copy of its drawing code.
