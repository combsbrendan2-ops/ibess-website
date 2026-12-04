# Onboarding Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-question-at-a-time onboarding overlay for new members that fills their profile, ends in a "Welcome to IBESS" constellation finale, and is configured by the board.

**Architecture:** The rules live in a pure module (`src/lib/onboarding-flow.ts`) with node tests. Settings and the per-member state (`onboarded_at`, `onboarding_seen`) extend the existing `directory_settings` and `member_profiles` tables. The hub layout decides on the server whether to show the overlay. It renders the overlay outside a `Suspense` boundary that holds the hub, which stays `inert` and has its entrance paused until the finale lifts.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind 4, Supabase, framer-motion 12, `node --test` via tsx.

**Spec:** `docs/superpowers/specs/2026-12-04-onboarding-flow-design.md`

## Global Constraints

- Never lock anyone out: any load error means "no overlay". Two failed loads or saves in a row show "Continue to the hub".
- Only `transform` and `opacity` animate. `prefers-reduced-motion` turns every transition into a ~150 ms opacity fade.
- Question transition ~320 ms with an x offset of ±40 px. The finale runs ~2.5 s and holds at most +1.5 s while the hub is still streaming.
- Title max 120 chars, help max 240 chars.
- `schema.sql` is re-run on purpose, so the backfill runs only in the guarded block that adds `onboarded_at`.
- Copy follows the repo's style: verb-first buttons, curly apostrophes, no blame in error messages.

## Review Focus

1. A Google-photo member who taps **Add later** must not be asked again, and must not be stuck under Require. Covered by `planFor` tests in Task 1.
2. The Require re-show must include required fields that were skipped or are turned off, and must offer no Skip. Covered in Task 1.
3. A saved admin list with unknown or missing keys must normalise without throwing. Covered in Task 1.
4. Preview mode must never write. The flow takes `preview` and skips every network write. Checked in Task 4 by code review.
5. A grad year already set must never be asked, since `PUT /api/profile` would 403. Covered in Task 1 (`answered('grad_year')`).

---

### Task 1: Pure onboarding rules

**Files:**
- Create: `src/lib/onboarding-flow.ts`
- Test: `src/lib/onboarding-flow.test.ts`

**Interfaces — Produces:**
- `type QuestionKey = 'photo'|'grad_year'|'majors'|'clubs'|'field_interests'|'experiences'|'linkedin'|'privacy'`
- `type OnboardingQuestion = { key: QuestionKey; enabled: boolean; title: string; help: string }`
- `type SkipMode = 'optional'|'any'|'none'`, `SKIP_MODES: { value: SkipMode; label: string; hint: string }[]`
- `QUESTION_KEYS: QuestionKey[]` (spec table order), `DEFAULT_QUESTIONS: OnboardingQuestion[]` (all enabled)
- `normalizeQuestions(raw: unknown): OnboardingQuestion[]`. Non-array or empty → defaults. Drops unknown/duplicate keys. Appends missing keys **disabled**. Blank title/help → default. Over-length text is truncated.
- `cleanQuestions(body: unknown): { error: string } | { questions: OnboardingQuestion[] }`. Strict: must contain all 8 keys once, and title ≤120 / help ≤240 (else an error). Blank text means the default.
- `questionField(key: QuestionKey): RequiredField | null` (privacy → null)
- `answered(key, person: DirectoryPerson, seen: string[]): boolean`. `photo` → `has_uploaded_photo || seen.includes('photo')`. `privacy` → `seen.includes('privacy')`. Every other key matches `missingRequired`.
- `type FlowPlan = { kind: 'none' } | { kind: 'first-run' | 'require'; questions: OnboardingQuestion[] }`
- `planFor(args: { person: DirectoryPerson; onboardedAt: string|null; seen: string[]; settings: DirectorySettings }): FlowPlan`
  - `onboardedAt === null` → first-run: enabled questions where `!answered`. Empty → `none`.
  - otherwise, `settings.onboarding_mode === 'required'` → `missingRequired(person, required_fields)` (Google photo counts) mapped to questions in the admin order, **ignoring enabled and seen** → `require`. Empty → `none`.
  - else `none`.
- `canSkip(q: OnboardingQuestion, plan kind, skipMode, required: RequiredField[]): boolean`. `require` → false, except `photo` is never shown there once a Google photo exists. `photo` in first-run → always true ("Add later"). `any` → true. `none` → false. `optional` → `!required.includes(questionField(key))`.

- [ ] **Step 1: Write failing tests** `normalizeQuestions` (defaults on garbage, unknown dropped, missing appended disabled, blank title→default), `cleanQuestions` (rejects missing key, 121-char title), `answered` (Google photo not answered first-run, `seen` photo answered, privacy via seen, grad_year set), `planFor` (new member all 8; disabled excluded; onboarded+nudge → none; onboarded+required with skipped+disabled `majors` → require [majors]; Google photo satisfies require), `canSkip` (each mode; photo always skippable first-run; nothing skippable in require).
- [ ] **Step 2:** `npm test` → fails (module missing).
- [ ] **Step 3:** Implement. Extend `RequiredField`-adjacent types in `src/lib/types.ts`: `DirectorySettings` gains `onboarding_questions: OnboardingQuestion[]; onboarding_skip_mode: SkipMode` (import types from onboarding-flow, or define there and re-export, avoiding a cycle).
- [ ] **Step 4:** `npm test` → pass. Fix the existing test fixtures that build `DirectorySettings`.
- [ ] **Step 5:** Commit.

### Task 2: Schema and data layer

**Files:** Modify `supabase/schema.sql`, `src/lib/members-db.ts`, `src/lib/onboarding.ts`

**Produces:**
- SQL: `directory_settings.onboarding_questions jsonb not null default '[]'`, `onboarding_skip_mode text not null default 'optional' check in (...)`. In a `do $$` block: if `member_profiles.onboarded_at` is missing → add it plus `onboarding_seen text[] not null default '{}'`, then `update member_profiles set onboarded_at = now()`.
- `loadSettings()` returns the new fields (via `normalizeQuestions`, skip mode defaulting to `optional`). `saveSettings(patch: Partial<DirectorySettings>)` writes only the given columns.
- `loadOnboardingState(email): Promise<{ onboarded_at: string|null; seen: string[] }>`. A missing row → `{ null, [] }`.
- `markSeen(email, key: QuestionKey)`: upsert, appending the key if absent. `markOnboarded(email)`: upsert with `onboarded_at = now()` when null.
- `src/lib/onboarding.ts`: `loadFlow(email): Promise<{ plan: FlowPlan; person: DirectoryPerson|null; settings: DirectorySettings }>`, catching errors → `{ plan: { kind: 'none' } … }`. Keep `loadOnboarding` (banner) unchanged.

- [ ] Steps: implement → `npx tsc --noEmit` clean → commit.

### Task 3: API routes

**Files:** Create `src/app/api/onboarding/route.ts` (GET: plan + person + skip mode + required fields + gradYearLocked), `src/app/api/onboarding/seen/route.ts` (POST `{ key }`, validated against `QUESTION_KEYS`), `src/app/api/onboarding/complete/route.ts` (POST), `src/app/api/admin/onboarding/route.ts` (GET/PUT `{ questions, onboarding_mode, required_fields }`, `roster.edit`, audit `onboarding.settings_update`), `src/app/api/admin/onboarding/skip-mode/route.ts` (PUT `{ skip_mode }`, real `isAdmin` only, audit). Modify `api/admin/directory-settings` PUT to save only its two fields.

- [ ] Steps: implement → `npx tsc --noEmit` → commit.

### Task 4: The overlay

**Files:** Create in `src/components/onboarding/`:
- `OnboardingOverlay.tsx`: client. Props `{ plan, person, skipMode, requiredFields, canFinishLater: boolean, preview?: boolean, onDone(): void }`. Owns the step index and direction, saves (full-profile `PUT /api/profile` with the one field merged, then `POST seen`), counts failures, and renders the progress bar, `AnimatePresence`, Back/Skip/Continue, Finish later, and the escape link. It is a dialog with a focus trap, and Esc is ignored. On the last question: first-run → `POST complete` → `WelcomeFinale`. Require → `onDone` directly.
- `questions.tsx`: one input per key, `{ value, onChange, person }`, using chips for majors/interests, a year `<select>`, experience rows, LinkedIn with `LINKEDIN_RE`, and privacy toggles. Photo uses `HeadshotCropper` and the photo endpoint.
- `ClubPicker.tsx`: a controlled combobox (`clubs`, `onChange`) lifted from `ProfileForm`'s club section. ProfileForm stays untouched.
- `WelcomeFinale.tsx`: canvas constellation (`fitCanvas` from `landing/pointer.ts`) gathering into a ring, with "Welcome to IBESS" letters staggered in. Calls `onReveal()` at ~2.2 s (or once `hubReady`, max +1.5 s), then the overlay plays its curtain lift. Reduced motion → a text fade.
- `OnboardingShell.tsx`: client wrapper used by the layout. It holds `open` state, applies `inert`/`aria-hidden` and the `onboarding-pending` class to the hub wrapper while open, and removes them on reveal. After a first-run finish it calls `router.refresh()`.

- [ ] Steps: implement → `npx tsc --noEmit` + `npm run lint` → commit.

### Task 5: Hub layout wiring

**Files:** Modify `src/app/hub/layout.tsx`, `src/components/members/OnboardingGate.tsx`, `src/lib/profile.ts` (`onboardingGate` no longer returns `redirect`; `required` → `banner` when the overlay isn't showing), `src/lib/profile.test.ts`, `src/app/globals.css` (`.onboarding-pending .hub-enter, .onboarding-pending .hub-section { animation-play-state: paused }`).
- The layout calls `loadFlow`, renders `<OnboardingShell>` with the overlay, and wraps HubNav plus children in `<Suspense fallback={null}>`. The server redirect to `/hub/profile` is removed.

- [ ] Steps: update the `onboardingGate` test → implement → `npm test`, `npx tsc --noEmit` → commit.

### Task 6: Admin page and Dev setting

**Files:** Create `src/app/hub/admin/onboarding/page.tsx`, `src/components/hub/admin/OnboardingAdmin.tsx` (SortableList rows: switch, title, help, reset, required badge; reminder mode radios; required-field checkboxes; Save; **Preview the flow** opens `OnboardingOverlay` with `preview` and every enabled question), `src/components/hub/admin/SkipModePicker.tsx`. Modify `HubNav.tsx` (Onboarding under Board tools with `roster.edit`), `dev/page.tsx` (adds SkipModePicker), `MembersDirectory.tsx` (remove the settings tool, link to the new page), delete `OnboardingSettings.tsx`, update `README.md`.

- [ ] Steps: implement → `npm run build` and `npm test` → commit and push.
