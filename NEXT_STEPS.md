# Better You — Next Steps

## How to use this file

1. Read `STATUS.md` for full project context and tech stack.
2. Read `PRODUCT_FOUNDATIONS.md` for domain rules, entities, and API surface (authoritative).
3. Find the first phase below where status is `[ ]` and all prerequisites are `[x]`.
4. Mark it `[~]`, implement only what's listed, mark it `[x]` when done.
5. Verify with `pnpm typecheck && pnpm lint` from the repo root before finishing.

---

## Status
- `[ ]` Not started · `[~]` In progress · `[x]` Complete

### Demo Account (Dev / Seeded Data)
- **Email:** `pedroluna2@hotmail.com`
- **Password:** `123456789`
*(Dev/demo data only — do not reuse for real accounts.)*

---

## B1 — Backend Scaffold `[x]`
**Prerequisites**: none  
**Scope**: Create the `backend/` package. No business logic yet.

- Init `backend/` as a Next.js 15 App Router + TypeScript package named `@better-you/backend`
- `pnpm-workspace.yaml` already lists it — just needs the folder and `package.json`
- Add `@better-you/shared: workspace:*` as a dependency
- Match ESLint/Prettier config style from root
- `backend/.env.example`: `DATABASE_URL`, `JWT_SECRET`, `PORT=3000`
- `backend/app/api/health/route.ts`: returns `{ ok: true }` — only route needed for this phase
- Run `pnpm install` from root after creating `package.json`

---

## B2 — Database Schema & Migrations `[x]`
**Prerequisites**: B1 `[x]`  
**Scope**: PostgreSQL schema using entities from `PRODUCT_FOUNDATIONS.md §8`.

- ORM: **Drizzle** (`drizzle-orm` + `drizzle-kit` + `postgres` driver)
- Tables: `users`, `availability`, `goals`, `paths`, `steps`, `checkins`, `checkpoints`, `journeys`, `path_templates`
- Import TypeScript types from `@better-you/shared` — do not redeclare
- Add scripts: `db:generate`, `db:migrate`, `db:studio`
- Run `db:generate` to emit the initial migration

---

## B3 — Auth Endpoints `[x]`
**Prerequisites**: B2 `[x]`  
**Scope**: JWT auth designed to be replaced by Auth0/Clerk later.

- Packages: `bcryptjs`, `jsonwebtoken` + types
- `backend/lib/auth.ts`: `signJwt` / `verifyJwt` helpers
- `backend/lib/withAuth.ts`: route handler wrapper → injects `userId`, returns 401 if invalid
- `POST /api/auth/register`, `POST /api/auth/login`
- `GET /api/me`, `PATCH /api/me/preferences` (both protected)
- Reuse/extend Zod schemas from `shared/src/schemas.ts`
- All responses: `{ data: T }` on success, `{ error: string }` on failure

---

## B4 — Goals & Steps CRUD `[x]`
**Prerequisites**: B3 `[x]`  
**Scope**: Core APIs. Rules in `PRODUCT_FOUNDATIONS.md §7` (state machine) and `§Quick Reference`.

- `GET /api/goals`, `POST /api/goals` (include capacity/overload check on create)
- `POST /api/goals/:id/transition`
- `GET /api/goals/:id/steps`, `POST /api/goals/:goalId/steps`, `PATCH /api/steps/:id`

---

## B5 — Check-ins & Checkpoints `[x]`
**Prerequisites**: B4 `[x]`  
**Scope**: Daily loop and weekly reflection. Rules in `PRODUCT_FOUNDATIONS.md §Quick Reference`.

- `POST /api/checkins` — idempotent by `(step_id, date)`; immutability rules enforced server-side
- `GET /api/checkins`
- `POST /api/checkpoints`, `POST /api/adjustments`

---

## B6 — Path Templates `[x]`
**Prerequisites**: B2 `[x]`  *(can run parallel to B3–B5)*  
**Scope**: Read-only template catalog.

- Seed `path_templates` with a few entries per `LifeDomain`
- `GET /api/path-templates`, `GET /api/path-templates/:id`
- `POST /api/goals/from-template` — create goal + path + steps in one transaction

---

## S1 — Hosting & Database Setup `[x]`
**Prerequisites**: B1 `[x]`  
**Scope**: Cloud infrastructure for backend and database.

### Vercel (Backend Hosting)
- Created free Vercel account at vercel.com
- Installed Vercel CLI: `npm i -g vercel`
- Linked `backend/` to a new Vercel project: `cd backend && vercel link`
  - Root directory: `./` (already inside `backend/`)

### Neon (PostgreSQL via Vercel Integration)
- Provisioned Neon Postgres from the Vercel dashboard:
  - Project → Storage → Create → Neon Postgres
  - Region: São Paulo, Brazil (East) — closest to target users
  - Auth: disabled (project uses its own JWT auth)
- Vercel auto-injects `DATABASE_URL` and `POSTGRES_*` env vars into the project

### Local Setup
- Pulled env vars locally: `cd backend && vercel env pull .env`
  - `.env` is git-ignored — never commit it
- Applied migrations to Neon: `pnpm db:migrate`
- Seeded initial data: `pnpm db:seed`

### Deployment Notes
- Backend deploy: `cd backend && vercel --prod` (or push to main with Vercel GitHub integration)
- Mobile `API_BASE_URL` defaults to `http://10.0.2.2:3000` (Android emulator)
  - Override for physical device: `API_BASE_URL=http://<LAN_IP>:3000 pnpm start`
  - For production: set `API_BASE_URL` to the Vercel deployment URL

---

## F1 — API Client & Auth (Mobile) `[x]`
**Prerequisites**: B3 `[x]`  
**Scope**: Replace mocks with real API calls; add auth gate.

- `mobile/src/lib/apiClient.ts` — typed fetch wrapper using `API_BASE_URL` (already in `mobile/src/lib/env.ts`)
- Store JWT in MMKV; attach to every request
- `mobile/src/features/auth/useAuth.ts` — login/register React Query hooks
- `mobile/app/auth/login.tsx`, `mobile/app/auth/register.tsx`
- Gate `(tabs)` layout behind auth in `mobile/app/_layout.tsx`
- Drawer menu (`mobile/components/navigation/Drawer.tsx`) with logout, accessible from all tabs via floating hamburger button in `(tabs)/_layout.tsx`
- Token storage uses AsyncStorage (MMKV deferred to native dev build)

### F1.1 — Password Reset `[x]`
**Prerequisites**: B3 `[x]`, F1 `[x]`  
**Scope**: End-to-end forgot/reset password flow (backend + mobile).

- Shared Zod schemas: `ForgotPasswordSchema`, `ResetPasswordSchema`
- DB table: `password_reset_tokens` (SHA-256 hashed tokens, 1h expiry, single-use)
- Backend routes: `POST /api/auth/forgot-password` (anti-enumeration), `POST /api/auth/reset-password`
- Email helper: `backend/lib/email.ts` (logs reset token in dev; ready for Resend/SMTP in prod)
- Mobile screens: `mobile/app/auth/forgot-password.tsx`, `mobile/app/auth/reset-password.tsx`
- Link from `mobile/app/auth/login.tsx` ("Forgot password?") and mutations in `useAuth.tsx`

---

## F2 — Goals Screen (Real Data) `[x]`
**Prerequisites**: F1 `[x]`, B4 `[x]`  
**Scope**: Remove mock imports from `mobile/app/(tabs)/goals.tsx`.

- `mobile/src/features/goals/useGoals.ts` — `GET /api/goals`
- `mobile/src/features/goals/useMutateGoal.ts` — create/transition mutations
- Wire the "GOALS" / "JOURNEYS" tab selector to actually filter content
- Fix `BottomNav` `case "act"` on Goals tab (currently a no-op `break`)

### F2.1 — Goal Creation Screens (Custom Goal Flow) `[x]`
**Scope**: Two-stage flow — define goal then add steps. Feels like one continuous action.

- `mobile/app/goals/new-custom.tsx` — Stage 1: domain carousel + title + intent + completion criteria + journey link + overload strip; CTA "Next: Add Steps →"
- `mobile/app/goals/new-custom-steps.tsx` — Stage 2: goal recap chip + step builder (name + duration chips + frequency chips) + "Create Goal" CTA; escape hatch to skip steps
- Shared two-step progress pill component ("1 · Define" / "2 · Add Steps") used across both screens
- Domain carousel: horizontally scrollable, snap-to-center, peeking next card as affordance
- Overload strip shown in both stages, updated in Stage 2 as steps are added
- On submit: `POST /api/goals` → then batch `POST /api/goals/:id/steps` for each defined step

### F2.2 — Goal Dates, Temperature, Check-ins Screen & Reset Cycles `[x]`
**Prerequisites**: F2 `[x]`, B5 `[x]`  
**Scope**: Surface goal warmth/engagement, start/target dates, check-ins history screen, icon actions on GoalCard, and reset-with-cycle-snapshot.

- Shared schemas: `startDate`/`targetDate` on goal schemas + `ResetGoalSchema`
- DB: nullable `start_date`/`target_date` on `goals` + `goal_cycles` snapshot table (write-only history for future recommendations)
- Backend: `GET /api/goals/:id/checkins`, `POST /api/goals/:id/reset`, `startDate`/`targetDate` support in `GET/POST/PATCH /api/goals`
- Mobile:
  - Replace `Edit` link on `GoalCard` with icon actions (**Check-ins** + **Edit**)
  - Show `Last check-in`, temperature (`Warm` / `Drifting` / `Cold`), and `Target` date on expanded `GoalCard`
  - New `mobile/app/goals/checkins.tsx` screen (summary + check-ins list filtered to current cycle)
  - Editable `Start Date` / `Target Date` + **Reset Goal** action on `mobile/app/goals/[id].tsx`

### F2.3 — Check-in Calendar & Past Backfill `[x]`
**Prerequisites**: F2.2 `[x]`, B5 `[x]`  
**Scope**: Month calendar view and backfilling past check-ins inside `mobile/app/goals/checkins.tsx`.

- Interactive month calendar with colored dots (`done` / `skipped` / `missed`)
- Tap any past or current day (future dates disabled) to log a check-in via `POST /api/checkins`
- Start-date guard: prompt before moving `goal.startDate` earlier if chosen date `< startDate`

### F2.4 — Step Rotation Support (A/B/C Sequence) `[x]`
**Prerequisites**: F2.2 `[x]`, B4 `[x]`  
**Scope**: Lightweight alternating step sequence independent of fixed weekdays (e.g., Push → Pull → Legs).

- Add nullable `rotation_group` (`text`) and `rotation_order` (`integer`) on `steps` + migration
- Update shared step schemas and `POST/PATCH` step routes
- Update `useCheckins.ts` to pick the next step in a rotation group based on last `done` check-in
- Rotation UI (`Alternate steps A → B → C`) + shared schedule inside `mobile/app/goals/[id].tsx`
- Expanded `GoalCard` now fetches steps and shows real `Load`, `Days`, and `STEPS` summary (with `A/B/C` badges)
- Collapsed `GoalCard` shows real `Progress` (`done ÷ expected`) for time-bound/completed goals and `Engagement` meter (`Warm` / `Cooling` / `Cold`) for ongoing goals

---

## F3 — Home/Act Screen (Real Data) `[x]`
**Prerequisites**: F1 `[x]`, B5 `[x]`  
**Scope**: Remove mock imports from `mobile/app/(tabs)/index.tsx`.

- `mobile/src/features/checkins/useCheckins.ts` — today's steps + status
- `mobile/src/features/checkins/useSubmitCheckin.ts` — `POST /api/checkins`
- Implement the two `TODO` handlers in `index.tsx` (step action + step detail navigation)

---

## F4 — Goal Creation Flow `[ ]`
**Prerequisites**: F2 `[x]`, B6 `[x]`  
**Scope**: New screens for creating a goal from a template.

- `mobile/app/goals/new.tsx` — template browser
- `mobile/app/goals/confirm.tsx` — review + overload warning (utilization >0.9)
- Use `mobile/utils/estimateCompletion.ts` for projected completion date

---

## F5 — Metrics Screen (Real Data) `[x]`
**Prerequisites**: F1 `[x]`, B5 `[x]`  
**Scope**: Remove mock imports from `mobile/app/(tabs)/metrics.tsx`.

- `mobile/src/features/metrics/useDomainStats.ts`
- Wire domain tab selector to filter displayed stats

---

## F6 — Push Notifications `[ ]`
**Prerequisites**: F1 `[x]`  
**Scope**: Fix the stub in `mobile/src/lib/notifications.ts` (permission always returns `true`).

- Real permission request flow
- Register Expo push token via `PATCH /api/me/preferences`
- Daily reminder at user-configured time

---

## X1 — Weekly Checkpoint Flow `[ ]`
**Prerequisites**: F3 `[x]`, B5 `[x]`  
**Scope**: In-app checkpoint UX per `PRODUCT_FOUNDATIONS.md §11`.

- Checkpoint screen with 3 prompts → `POST /api/checkpoints`
- Soft-gate new goal creation behind incomplete checkpoint (non-punitive — can dismiss)

---

## S2 — Production Email Delivery (MVP) `[ ]`
**Prerequisites**: F1.1 `[x]`, S1 `[x]`  
**Scope**: Wire a real transactional email provider into `backend/lib/email.ts` (`sendPasswordResetEmail`) before opening the app to real users.

### Requirements
- Custom sending domain (~$10–$15/year if not already owned) — required to send to arbitrary user addresses
- DNS records configured once: **SPF**, **DKIM**, and optionally **DMARC**
- Vercel env vars: provider API key (e.g., `RESEND_API_KEY`) and `EMAIL_FROM` (e.g., `Better You <noreply@yourdomain.com>`)
- Replace the `console.warn` in the production branch of `backend/lib/email.ts` with the provider SDK/HTTP call

### Provider Comparison & Costs
| Provider | Free Tier | First Paid Tier | Notes |
|---|---|---|---|
| **Resend** *(recommended)* | **3,000 emails/mo** (100/day cap), 3 domains | **$20/mo** (50,000 emails) | Best DX for Next.js + Vercel, React Email support, no card needed for free tier. |
| **Postmark** | **100 emails/mo** | **$15/mo** (10,000 emails) | Gold standard for transactional deliverability; steep jump after free tier. |
| **AWS SES** | Pennies | ~$0.10 / 1,000 emails | Cheapest at scale, more setup (IAM, sandbox exit review). |

### Recommendation
- **Default choice for MVP:** Use **Resend** on the free tier ($0/mo + domain cost) — plenty for MVP and beta testing.
- **Alternative:** If auth is migrated to **Clerk** or **Auth0** before launch, they handle password-reset emails out of the box, making this task unnecessary.
- **Nice-to-have at launch:** Switch from a 64-char copy/paste reset token to a deep link (`betteryou://auth/reset-password?token=...`) or a 6-digit OTP code.

---

## F6.1 — User Timezone Support `[ ]`
**Prerequisites**: F1 `[x]`, B3 `[x]`  
**Scope**: Persist user IANA timezone for accurate push notifications, streaks, and backend day-boundary calculations.

- Add nullable `timezone` (`text`, e.g. `America/Sao_Paulo`) column to `users` + migration
- Accept `timezone` in `PatchPreferencesSchema` and `PATCH /api/me/preferences`
- Auto-detect device timezone via `expo-localization` (`getCalendars()[0]?.timeZone`) and sync on login/app start
- Also update `useSubmitCheckin` to use local `YYYY-MM-DD` (matching `useCheckins.ts`)

---

## C1 — Community / Social MVP `[x]`
**Prerequisites**: B3 `[x]`, B5 `[x]`, F1 `[x]`  
**Scope**: Ambient community presence per `PRODUCT_FOUNDATIONS.md §5 & §8` (not a social feed; skip Pod clustering & strict points enforcement for MVP v1).

- **DB & migration**: `posts` (`id`, `user_id`, `type`: `BOOST_REQUEST | PROGRESS_SHARE`, `domain`, `body`, `anonymous`, `status`: `open | closed | expired`, `created_at`), `post_replies` (`id`, `post_id`, `user_id`, `body`, `created_at`), `activity_signals` (`id`, `user_id`, `domain`, `type`, `summary`, `created_at`)
- **Shared Zod schemas**: `CreatePostSchema`, `CreateReplySchema`, `ApiPostSchema`, `ApiReplySchema`, `ApiActivitySignalSchema`
- **Backend API**:
  - `GET /api/posts`, `POST /api/posts`, `POST /api/posts/[id]/replies`
  - `GET /api/activity-signals` (recent ambient signals, excluding caller's private details)
  - Emit an `activity_signals` row when check-ins/posts/replies are created (lightweight hook in existing routes)
- **Mobile**:
  - `mobile/src/features/community/useCommunity.ts` (React Query hooks)
  - `mobile/app/community/index.tsx` (ambient signals strip + Boost Requests / Progress Shares list + reply & create post modal)
  - Entry point in `Drawer.tsx` (or `BottomNav`)

---

## A1 — AI Assistant MVP (Text + Voice) `[x]`
**Prerequisites**: B4 `[x]`, B5 `[x]`, F1 `[x]`  
**Scope**: Simple chat interface supporting text and audio messages to view/create/update goals and log check-ins.

- **Backend**:
  - Install `@google/genai` (supports text + audio natively in one call; no separate Whisper step)
  - Env var: `GEMINI_API_KEY` in `backend/.env`
  - `POST /api/assistant` (protected with `withAuth`): accepts `{ message?: string, audioBase64?: string, audioMimeType?: string, history?: [...] }`
  - Function-calling tools wrapping existing DB logic: `listGoals`, `createGoal`, `updateGoal`, `logCheckin`
  - Returns `{ data: { reply: string, actions: Array<{ tool, summary, ok }> } }`
- **Mobile**:
  - Add audio recording package compatible with Expo SDK 54 (`expo-audio` or `expo-av`)
  - `mobile/app/assistant/index.tsx`: chat messages + text input + mic record/stop button + action summary pills
  - Entry point in `Drawer.tsx` (or floating button)
- **v1 scope guard**: Keep chat history in client state (no `chat_messages` table yet); degrade gracefully if `GEMINI_API_KEY` is missing

---

## M1 — Expo SDK 54 → 58 Upgrade `[~]`
**Prerequisites**: none  
**Scope**: Iteratively upgrade `mobile/` from Expo SDK 54 to latest stable (**SDK 58**, avoiding SDK 59 beta).

### Already Completed (saved on disk)
- Upgraded iteratively via `npx expo install expo@^<N>.0.0 --fix` through **54 → 55 → 56 → 57 → 58** (`expo ~58.1.5`, `react-native 0.88.2`, `react 19.3.0`, `react-dom 19.3.0`, `expo-router ~58.1.2`, `jest ^30.5.2`, `jest-expo ^58.0.18`, `@types/jest ^30.0.0`, `@types/react ^19.3.4`, `typescript ^6.0.3`).
- Removed unused `react-native-mmkv` from `mobile/package.json` (had zero imports in `mobile/`).
- Updated `mobile/app.config.ts`:
  - Removed `newArchEnabled: true` (removed in SDK 55; New Arch is always on).
  - Removed `android.edgeToEdgeEnabled: true` (removed in SDK 55; edge-to-edge is always on).
  - Added required plugins: `"expo-localization"` (SDK 55), `"expo-splash-screen"` (SDK 56), `"expo-status-bar"` (SDK 57).
- Updated `mobile/components/Themed.tsx`: narrowed `useColorScheme()` to `"light" | "dark"` (`ColorSchemeName` now includes `"unspecified"`).
- Note: Unrelated pre-existing uncommitted changes on `master` (in `(tabs)`, `community`, `useAuth`, and `backend/app/api/posts/[id]/route.ts`) were left untouched.

### Automated Verification Status (SDK 58)
- **`expo-doctor`**: **20/20 checks passed** (no issues detected).
- **`pnpm --filter @better-you/mobile lint`**: **passed** (`0 errors, 2 pre-existing warnings`: `react-hooks/exhaustive-deps` in `app/_layout.tsx:82` and `components/navigation/Drawer.tsx:62`).
- **`pnpm --filter @better-you/mobile typecheck`**: all SDK 58 / RN 0.88 / TS 6.0 errors resolved; only **1 pre-existing unrelated error** remains in `components/goals/GoalCard.tsx:56` (`Property 'ratingDots' does not exist`).

### Completed Fixes (after SDK 58 bump)
- Added `@expo/dom-webview@~58.0.2` (resolved `expo-doctor` override mismatch with `55.0.6`).
- Migrated `mobile/app/assistant/index.tsx` from `expo-av` → `expo-audio` (`useAudioRecorder`, `useAudioRecorderState`, `RecordingPresets.HIGH_QUALITY`, `setAudioModeAsync`, `requestRecordingPermissionsAsync`), removed `expo-av`, installed `expo-audio@~58.0.12` and its required peer `expo-asset@~58.0.21`.
- Updated `mobile/app.config.ts`: moved top-level `splash` into `["expo-splash-screen", { ... }]` plugin tuple, added `["expo-audio", { microphonePermission: ... }]` and `"expo-asset"` plugins.
- Fixed RN 0.88 / TS 6.0 type errors:
  - `mobile/app/assistant/index.tsx`: `useRef<React.ComponentRef<typeof ScrollView>>(null)`
  - `mobile/components/navigation/Drawer.tsx`: `StyleSheet.absoluteFillObject` → `StyleSheet.absoluteFill`
  - `mobile/components/Themed.tsx`: `DefaultText["props"]` / `DefaultView["props"]` → `TextProps` / `ViewProps` from `react-native`
  - `mobile/tsconfig.json`: added `"types": ["jest"]`

### Remaining Work (manual / optional)
1. **Device / runtime verification (requires device, emulator, or EAS Build)**
   - Cannot run Xcode / iOS Simulator on Windows; verify on device/emulator or EAS Build:
     - Audio recording & playback in Assistant (`expo-audio`) — test mic permission prompt, record, stop, and send
     - Push notifications (`mobile/src/lib/notifications.ts`)
     - Splash screen & dark/light theme
     - Navigation flows (`expo-router 58`, async routes enabled by default)
     - Android release build (R8 enabled by default in SDK 58)
2. **Pre-existing / optional cleanup (unrelated to Expo upgrade)**
   - `mobile/components/goals/GoalCard.tsx:56` — `Property 'ratingDots' does not exist`.
   - `mobile/package.json` `transformIgnorePatterns` — fails on pnpm `.pnpm/` paths under Jest.
   - Non-blocking pnpm peer warnings (`@testing-library/react-native` v13 vs `>=14`, `react-test-renderer` 19.0 vs React 19.3, TS 6.0 vs `@typescript-eslint`/i18next/ts-jest, deprecated `@testing-library/jest-native`, `@react-native/eslint-config` expecting ESLint 8).
