# PlanCraftAI Personal Operating System

## Repository audit and implementation proposal

Status: proposed architecture; no production feature code changed by this document.

## 1. Executive conclusion

PlanCraftAI already has the execution engine required for a Personal Operating System:

- Vue 3/PWA and Capacitor clients with a shared design system.
- Firebase Authentication and Firestore with workspace membership rules.
- An Express/Firebase Admin gateway for tasks, reminders, AI, billing, workspaces and integrations.
- Existing goals, habits, creator, growth/CRM, focus, journal, reports and knowledge surfaces.
- A scheduler and multi-channel reminder delivery path.
- Remote feature flags and emulator-backed security tests.

The product should therefore be extended as a modular monolith. The primary architectural work is not to create another application or another database. It is to establish consistent domain contracts and move the core execution path behind the server boundary so that modules can create linked records and reminders atomically.

The first product slice should be:

1. security and identity hardening;
2. configurable module preferences and navigation;
3. a manual financial-management vertical slice;
4. a dashboard that consumes real module summaries;
5. goals and progress links.

Career, business, CRM, creator, research and immigration should be added as separately flagged modules on top of those contracts.

## 2. Current architecture

### Client

`apps/audit-agent-frontend` is a Vue 3 + Vite application using Pinia, Element Plus, Tailwind and the Firebase Web SDK. It includes responsive web/PWA views and is packaged for iOS and Android through `mobile/` and Capacitor.

The current application already has routes and services for:

- Today, daily/weekly/monthly planning and all tasks.
- Capture, Talk to Planner, voice transcription and AI task splitting.
- Reminders, focus sessions and notification setup.
- Goals, habits, journal, reports and reflections.
- Workspaces, invitations, billing and settings.
- Creator workflows and leader/growth surfaces.

The existing navigation is route-driven in `src/router/index.js`; feature-gated routes already use `featureFlag` metadata. Dashboard card visibility already has a workspace-scoped preference document in `src/services/dashboardPreferencesService.ts`.

### Backend

`apps/backend-node` is the main Express gateway. It uses Firebase Admin and already centralizes important operations in:

- `services/taskService.js`
- `services/reminderService.js`
- `services/notificationService.js`
- `services/workspaceService.js`
- `services/authIdentityService.js`
- `services/planService.js` and `services/entitlements.js`
- `services/intelligenceService.js`

The gateway also mounts separate route groups for goals-adjacent workflows, habits, creator/growth proxies, journal, reports, calendar, billing, knowledge, MCP and integrations. Separate services exist for goals, habits, creator, growth, posting and AI/NLP, but they share the Firebase-backed product ecosystem.

### Data and security

Firestore is the primary application store. Existing collections include `users`, `preferences`, `tasks`, `reminders`, `journalEntries`, `workspaces`, `workspace_members`, knowledge/approval collections and feature flags. The rules already distinguish personal user documents, workspace membership and workspace roles, and default-deny unknown paths.

The repository has Firestore rules tests under the frontend and backend emulator/security tests under `apps/backend-node/test`.

The current core loop is hybrid. `src/services/firebaseService.js` still performs direct client Firestore task reads/writes for most web flows, while iOS uses an API path in some cases and the backend separately schedules reminders and notifications. This creates a consistency boundary: a task write can succeed while a reminder, recurring occurrence or habit log fails independently.

`docs/core-loop-api-boundary.md` already documents the proposed `/api/v1` contract, identity model, idempotency, workspace authorization, time semantics and migration slices. It should be treated as the canonical foundation for the new modules.

## 3. Existing capability map

| Product area | Existing support | Reuse decision |
| --- | --- | --- |
| Daily execution | Tasks, planner views, capture, AI task parsing, focus sessions | Make the v1 API the canonical write path; preserve existing client service signatures during migration |
| Reminders | Reminder documents, scheduler, channel resolution, PWA/email/SMS/WhatsApp/voice integrations | Extend through a single linked-record reminder service; deduplicate by source record and schedule |
| Goals | Goals service, milestone generation, task/reminder bridges, frontend goals view | Make goals a first-class linked record instead of duplicating task data |
| Habits | Habit service, logs, analytics, coaching and streaks | Keep completion hooks server-side when task writes move to v1 |
| Creator | Creator service and frontend creator views for drafts, calendar, repurposing and publishing prep | Reuse as Creator Studio; add common record links and metrics contracts |
| Network/CRM | Growth service and leader contacts/events/messages surfaces | Reuse as the initial CRM foundation; clarify PlanCraft vs FounderContent ownership before adding acquisition features |
| Workspaces | Workspace routes, memberships, roles and security rules | Use workspace-scoped modules and workspace entitlements; do not introduce a second tenancy model |
| AI | AI provider routing, planner assistant, consent service, intelligence and usage limits | AI may summarize and suggest; it must cite source record IDs and require confirmation for mutations |
| Dashboard | Dashboard view and workspace-scoped card preferences | Convert cards into a registry of module summary providers with per-user/workspace visibility |
| Mobile | Capacitor iOS/Android shells, native auth and push/reminder services | Keep the API contract mobile-safe; do not make new modules depend on browser-only Firestore behavior |

## 4. Main findings and risks

### P0: consolidate the core write boundary

The client currently writes tasks directly to Firestore and then calls separate reminder endpoints. The existing implementation in `firebaseService.js` also contains client-side recurring-task and completion orchestration. The server already has most of the reusable logic, so new modules should not copy this pattern.

Required direction:

- Use the `/api/v1` task, reminder, device and session contracts from `docs/core-loop-api-boundary.md`.
- Keep legacy route names and frontend service signatures during migration.
- Make create/update/complete/delete plus reminder side effects server-owned and idempotent.
- Add optimistic concurrency (`version`/`If-Match`) before cross-device editing becomes common.

### P0: protect server-controlled account fields

The rules file has been hardened with a user-editable field allowlist, but this must remain a release gate. `role`, `plan`, entitlements, billing fields, canonical identity and similar authorization fields must only be written by trusted server code. The existing security tests should be expanded to prove this for every new collection and endpoint.

### P1: normalize identity across web and native flows

The repository already has identity resolution and native-session exchange logic. The `/api/v1/session` contract should be the single bootstrap path for all providers, returning a canonical user and an optional custom token. Do not add module-specific assumptions about Firebase UID, email, phone or provider identity.

### P1: make module configuration explicit

The current remote flags are global and limited. Personal Operating System modules need a user/workspace preference model with safe defaults and server-side entitlement checks. A module being hidden in navigation must not be treated as authorization.

### P1: prevent multi-currency data corruption

Financial records must carry an explicit ISO currency code and integer minor-unit amount. No dashboard or goal calculation may sum different currencies without a selected conversion-rate snapshot. Manual entry comes first; bank integrations remain out of scope for the initial vertical slice.

### P1: preserve product boundaries

The existing domain-boundary document separates PlanCraftAI execution/operations from FounderContentAI growth/revenue. Professional CRM and Creator Studio work should reuse existing services while keeping canonical ownership explicit. Cross-product actions should use versioned handoff contracts, not direct Firestore joins.

## 5. Target modular-monolith shape

Keep the current deployables and Firebase infrastructure. Add domain modules inside the backend gateway and frontend app with shared contracts:

```text
apps/backend-node/
  modules/
    platform/       # identity, workspace auth, entitlements, audit, idempotency
    execution/      # tasks, reminders, focus, capture links
    dashboard/      # summary cards and attention aggregation
    goals/          # goals, milestones, measurements, reviews
    finance/        # accounts, transactions, obligations, savings, net worth
    career/         # skills, learning, certifications, applications
    business/       # ideas, experiments, pipeline, revenue, profit
    network/        # contacts, organizations, interactions, follow-ups
    creator/        # ideas, scripts, calendar, publishing, metrics
    contributions/  # research, OSS, talks, awards, evidence
    life-admin/     # documents, expirations, appointments, custom reminders

apps/audit-agent-frontend/src/
  modules/
    registry.js     # label, route, icon, flag, entitlement, summary provider
    finance/
    career/
    business/
    network/
    creator/
    contributions/
    lifeAdmin/
```

This is a logical module layout, not a mandate to split services. Existing goals/creator/growth services can remain as implementation providers while contracts stabilize. Do not introduce a new database or microservice for a module until scale or ownership requires it.

## 6. Core domain contracts

Every module record should include:

```js
{
  id,
  workspaceId,
  ownerId,
  createdBy,
  status,
  source,
  createdAt,
  updatedAt,
  version
}
```

Cross-module relationships should be links, not copied fields:

```js
recordLinks/{id} = {
  workspaceId,
  sourceType,
  sourceId,
  targetType,
  targetId,
  relation,
  createdBy,
  createdAt
}
```

The execution engine should expose one server-side command for creating a task or reminder from a source record. Examples:

- `finance.obligation.due` → payment task/reminder.
- `career.milestone.created` → learning task set.
- `business.opportunity.follow_up_due` → follow-up task.
- `creator.content_idea.accepted` → publishing checklist.
- `life_admin.document_expiring` → renewal task/reminder.

Each generated record needs `sourceType`, `sourceId`, `generationKey` and an idempotency policy. Re-running a sync must update or no-op the existing linked task rather than create duplicates.

## 7. Finance vertical slice

The first new domain should be manual finance because it tests the most important data and security rules without requiring external bank integrations.

Recommended initial collections:

- `finance_accounts`
- `finance_transactions`
- `finance_recurring_rules`
- `finance_obligations`
- `finance_savings_goals`
- `finance_net_worth_snapshots`
- `finance_exchange_rates`

Minimum record rules:

- Every monetary amount is `{ minor: integer, currency: string }`; never use floating point for persisted money.
- Transactions have `state: actual | pending | projected`.
- Account and liability types are explicit; credit cards and loans are not disguised as generic expenses.
- A recurring rule creates projected transactions and can create a linked reminder.
- Exchange rates are explicit snapshots with source, timestamp and base/quote currencies.
- Net worth and cash-flow summaries show the currencies and conversion timestamp used.
- CSV/JSON import is preview-first, validates row-by-row, and never silently guesses a currency.

Initial user journey:

1. Enable Finance during onboarding or Settings.
2. Add an account and its currency.
3. Add/import a transaction with actual/pending/projected state.
4. Add a recurring obligation and confirm its reminder.
5. See monthly cash flow and net worth for one selected currency or an unconverted per-currency breakdown.
6. Link an obligation to a goal or task without duplicating the source record.

## 8. Dashboard and module preferences

The Life Dashboard should be a composition layer, not a second datastore. Each card should have:

- a stable card key;
- a module owner;
- a summary query with a bounded result;
- a deep link to the source module;
- an attention state and a reason;
- a feature flag/entitlement requirement;
- a default visibility value.

Initial cards:

- Today’s priorities;
- upcoming deadlines;
- cash-flow summary;
- active goals;
- career milestones;
- income opportunities;
- pending follow-ups;
- recent achievements;
- weekly progress;
- items needing attention.

The dashboard should degrade gracefully when a module is disabled or has no data. Preferences control visibility and order; authorization and entitlements remain server-side.

## 9. Goals and progress model

Use the following relationship as the canonical model:

```text
Life area → Goal → Milestones → Tasks/linked records → Measurements → Review
```

Goal progress must be explainable. Store:

- start value and target value, when quantitative;
- unit and currency, when applicable;
- deadline and status;
- linked record IDs;
- measurement history;
- the calculation method and last calculated timestamp;
- weekly reflection entries.

Qualitative goals should use milestone/task completion and explicit user reflection rather than invented percentages. AI may propose a measurement or summary but may not silently change a goal or create a commitment.

## 9A. Career & Skills source-of-truth contract

Career & Skills is the next module after Finance and Goals. Its records are the source of truth; tasks, reminders and dashboard cards are derived execution or summary views.

### Canonical records

- `career_skills`: the user's named skills, level scale, target level, status and explicit evidence references.
- `career_learning_plans`: a learning objective for one or more skills, with a target date, cadence and status.
- `career_certifications`: certifications, issuing body, issue/expiry dates, verification URL and status.
- `career_applications`: applications and interview stages, with company, role, next-action date and private notes.
- `career_projects`: portfolio work linked to one or more skills, with status, evidence URL and achievement notes.

Every record carries the common contract fields (`id`, `workspaceId`, `ownerId`, `createdBy`, `status`, `source`, `createdAt`, `updatedAt`, `version`). `ownerId` is required even inside a workspace so a career record cannot become visible merely because a user belongs to that workspace.

### Ownership and privacy

- Reads and writes are server-owned under `/api/v1/career`; clients do not write these collections directly.
- The record owner can read and mutate their career records. Workspace editors may manage shared records only when an explicit `visibility: shared` value is present.
- Application notes, interview feedback, compensation expectations and recruiter contact details default to `visibility: private` and are excluded from workspace summaries, analytics and AI payloads.
- Level changes, certification status and application stage changes must include `updatedBy` and preserve the previous version for optimistic concurrency checks.

### Bounded summary contract

`GET /api/v1/career/summary?asOf=YYYY-MM-DD&limit=...` returns a bounded, read-only view:

```json
{
  "module": "career",
  "asOf": "2026-12-27",
  "totals": {
    "activeSkills": 0,
    "activeLearningPlans": 0,
    "openApplications": 0,
    "upcomingMilestones": 0,
    "expiringCertifications": 0
  },
  "skillProgress": [],
  "attention": [],
  "recentAchievements": [],
  "links": []
}
```

The endpoint reads active records only and caps the response at 8 skill-progress rows, 10 attention items and 6 recent achievements. Each progress row includes `sourceRecordIds` and a `calculationMethod`; a skill without explicit current and target levels reports `progress: null` rather than an invented percentage. Attention items include `sourceType`, `sourceId`, `reason`, `dueAt` and a stable deep-link target.

### Cross-module links

- A learning-plan milestone may generate a task or reminder with `sourceType: career.learning_plan` and a deterministic `generationKey`.
- A skill or project may link to a Goal through the common record-link contract; the Goal stores the link, not a copied career progress value.
- Certification expiry may generate one renewal reminder and task; retries update or no-op the existing linked records.
- The first UI deep link is `/career?recordId={id}&section={skills|learning|certifications|applications|projects}`. A dashboard card must open this source view and must not duplicate the summary data.

### Initial boundaries and exit criteria

The first Career slice excludes job-board scraping, resume parsing, inferred skill levels, automatic company enrichment, compensation advice and AI mutations. It is ready for implementation when a user can create one skill and learning plan, link a milestone to a task, see a bounded explainable summary, and pass owner/workspace isolation, private-field redaction, idempotent generation and optimistic-concurrency tests.

## 10. Implementation phases

### Phase 0 — foundation and security

- Treat `docs/core-loop-api-boundary.md` as the baseline API contract.
- Finish the independent security slice: server-controlled user fields, no identity from `x-user-id`, protected carryover/test routes, and emulator tests for cross-user/workspace access.
- Add shared validation/error conventions and idempotency storage.
- Define module registry, module preference schema and feature-flag naming.
- Add migration/backfill scripts that are read-only by default and report counts before writes.

Exit criteria: existing task/reminder/auth tests pass; no user can read or mutate another user’s private data in emulator tests; all new module writes have an authenticated workspace owner.

### Phase 1 — configurable shell

- Add onboarding/settings module selection for professional, entrepreneur, student, freelancer, creator and researcher interests.
- Store selections separately from authorization and billing.
- Add module-aware primary navigation and route guards.
- Move dashboard card preferences behind the same preference API used by the core loop.
- Hide unfinished modules behind flags without deleting routes or data.

Exit criteria: a user can enable multiple modules, refresh on web/mobile, and get the same navigation and visible dashboard cards without affecting existing tasks.

### Phase 2 — Finance

- Implement manual accounts, transactions, categories, recurring obligations, liabilities, savings goals and net-worth snapshots.
- Add integer minor-unit arithmetic, explicit currencies and preview-first CSV/JSON import/export.
- Generate linked payment reminders using the execution service.
- Add security, validation, arithmetic and duplicate-generation tests.

Exit criteria: a user can reconcile one month of manual records and see totals that identify currency and transaction state.

### Phase 3 — Life Dashboard

- Add backend summary endpoints with bounded reads.
- Add card registry, deep links, attention reasons and empty states.
- Keep the existing design system, responsive layout and dark mode.

Exit criteria: the dashboard answers “where do I stand?” from live records and every card opens its source module.

### Phase 4 — Goals and progress

- Unify the existing goals service with linked tasks and measurements.
- Add explainable progress calculations and weekly reflections.
- Connect finance, career and business records through links rather than duplicated goal fields.

Exit criteria: every displayed progress value can show its source records and calculation method.

### Phase 5 — Career and Skills

- Add skills, learning plans, certifications, applications, target companies, achievements and portfolio projects.
- Reuse task/reminder scheduling for learning and interview workflows.
- Keep compensation private and currency-aware.

### Phase 6 — Business and Network

- Reuse growth/leader capabilities for contacts, organizations, interactions and follow-ups.
- Add business ideas, experiments, opportunities, revenue streams and profit records.
- Distinguish estimated opportunities from confirmed revenue in both schema and UI.

### Phase 7 — Creator and Contributions

- Extend existing creator workflows into a visible idea → research → script → calendar → publish pipeline.
- Add contribution records with evidence URLs/documents and measured impact.
- Never infer or fabricate achievements, recognition or publication status.

### Phase 8 — Life administration

- Add country/circumstance-neutral documents, expiration milestones, appointments and custom reminders.
- Keep official source links and evidence references.
- Present legal/immigration information as user-managed records, not eligibility advice.

### Phase 9 — Reviews and AI intelligence

- Add weekly/monthly review summaries over bounded, cited records.
- Include completed work, overdue work, financial changes, skill progress, relationship follow-ups, advancing opportunities and bottlenecks.
- Require explicit confirmation before changing goals, creating tasks or creating commitments.
- Record the source record IDs used for every generated insight.

## 11. Testing and migration strategy

### Automated tests

- Firestore emulator rules: cross-user isolation, workspace roles, server-only fields and new module collections.
- Backend contract tests: schema validation, authorization, idempotency, optimistic concurrency and error shapes.
- Domain tests: money arithmetic, currency conversion snapshots, progress calculations, recurring-generation keys and reminder deduplication.
- Integration tests: source record → linked task/reminder; task completion → goal/habit updates; dashboard summaries → deep links.
- Frontend smoke tests: onboarding module selection, settings persistence, dashboard empty/loading/error states and mobile route bootstrap.

### Backward compatibility

- Do not rename or delete legacy collections during the first rollout.
- Add new collections and API routes alongside existing routes.
- Preserve existing frontend service signatures while switching their internals behind feature flags.
- Backfill only when a read path has been validated; keep a migration report with counts and failures.
- Keep an explicit rollback flag for each migrated write path.

### Operational safeguards

- No sensitive financial or life-administration fields in analytics payloads or logs.
- Explicit consent before sending sensitive records to AI providers.
- Server-side plan/entitlement checks for all mutating endpoints.
- Audit mutations and generated links without storing raw sensitive content in telemetry.
- Export and deletion must include all module collections and linked records.

## 12. Delivery log

### Foundation slice — delivered 2026-12-27

- Added a server-owned module catalog for Finance, Career, Business, Network, Creator, Contributions and Life Administration.
- Added authenticated `GET/PATCH /api/v1/me/modules` endpoints backed by `user_module_preferences/{uid}`.
- Added Settings → More settings → Life modules controls with multi-select persistence.
- Added an explicit Firestore deny rule for direct client access to module preferences.
- Added account-deletion cleanup and emulator tests for unauthenticated access, cross-user isolation, body `userId` spoofing and invalid module IDs.
- Verified backend unit tests (27 passing), security emulator tests (32 passing), frontend lint and the production SSG build.

The module choices are preferences only. They do not grant access, change billing, or expose unfinished module routes. That separation is intentional and will remain in the Finance and Dashboard slices.

### Finance vertical slice — delivered 2026-12-27

- Added workspace-scoped Finance accounts and transactions behind `/api/v1/finance`.
- Persisted integer minor-unit amounts with explicit currency, account kind, transaction flow and `actual`/`pending`/`projected` state.
- Added per-currency net-worth and cash-flow summaries without implicit currency conversion.
- Added a Finance route with account creation, transaction entry, monthly summaries and recent transaction removal.
- Added module-aware navigation so Finance appears only after the user enables it.
- Added explicit Firestore deny rules, account-deletion cleanup, arithmetic tests and workspace/role isolation tests.

The first Finance slice intentionally excludes bank integrations and automatic exchange rates. Recurring obligations and import handling are delivered in the follow-on slice below with preview-first and idempotent writes.

### Finance obligations and import-preview slice — delivered 2026-12-27

- Added recurring obligation preview and confirmation under `/api/v1/finance/obligations`, supporting weekly, biweekly and monthly schedules.
- Confirmed obligations create one projected finance transaction plus one linked recurring task; optional reminders use deterministic IDs so retries do not duplicate records.
- Added workspace-scoped `finance_obligations` and `finance_record_links` collections with account-deletion cleanup and server-only Firestore rules.
- Added CSV/JSON import preview with row-level validation, followed by an editor-only import commit endpoint.
- Import commits require an idempotency key, revalidate the original payload, reserve a workspace-scoped import run and use deterministic transaction IDs so retries cannot duplicate rows.
- Added recurring-obligation and import-preview UI to Finance, including the first six occurrence preview and active-link status.
- Added a Finance pulse card to the dashboard, gated by the Finance module preference.
- Added emulator coverage for preview read-only behavior, workspace roles, linked transaction/task/reminder idempotency, import validation/replay/conflicts and import preview isolation.
- Verified backend unit tests (31 passing), security emulator tests (38 passing), Firestore rules tests (31 passing), targeted frontend lint and the production SSG build.

### Finance savings-goal linkage slice — delivered 2026-12-27

- Added preview and confirm endpoints for linking an existing Goals record to an asset account.
- Validated goal ownership and workspace membership server-side before creating the link.
- Persisted one deterministic `finance_goal_links` record per workspace/goal and appended a Finance source link to the existing Goal document.
- Added explainable progress calculations from the account balance at link time: baseline, current balance, target balance, net change, remaining amount and formula.
- Added Finance UI for selecting an active Goal, previewing the baseline/target calculation and viewing live linked progress.
- Added pure math tests and emulator coverage for Goal ownership, read-only preview, source-link persistence, live account progress and retry idempotency.
- Verified backend unit tests (31 passing), security emulator tests (38 passing), targeted frontend lint and the existing production build path.

### Finance recurring-generation slice — delivered 2026-12-27

- Added a bounded recurring-obligation generator that fills the configured 30-day look-ahead window without creating duplicate transaction or link records.
- Added deterministic `generationKey` audit records for every generated occurrence and persisted the obligation's last-generation metadata and next occurrence.
- Wired the generator into the backend scheduler with an hourly default cron and environment overrides for deployment control.
- Kept recurring task creation owned by the existing task recurrence flow so the finance sweep does not create duplicate tasks or reminders.
- Added emulator coverage for bounded work, look-ahead generation, generation-key auditing and retry-safe sweeps.
- Verified backend unit tests (31 passing), security emulator tests (39 passing) and syntax/diff checks.

### Finance net-worth and liability-payoff slice — delivered 2026-12-27

- Added a read-only `/api/v1/finance/net-worth` view with as-of dates, currency-separated assets, liabilities and net worth, plus bounded snapshot history.
- Added editor-only deterministic snapshots under `finance_net_worth_snapshots`; repeated captures for the same workspace/date update the checkpoint instead of creating duplicates.
- Added explainable liability payoff views based on current liability balance and average actual inflow payments over active trailing months, with no invented interest, fees or exchange rates.
- Added Finance UI for capturing checkpoints and reviewing net worth and liability payoff estimates.
- Added account-deletion cleanup, server-only Firestore rules, pure math coverage, workspace isolation tests and snapshot permission/idempotency coverage.
- Verified backend unit tests (32 passing), security emulator tests (40 passing), Firestore rules tests (31 passing), targeted frontend lint and the production SSG build.

### Goals-side Finance progress slice — delivered 2026-12-27

- Loaded live Finance savings links into Goals without changing unlinked goal behavior.
- Added a Finance progress badge to linked goal cards and the selected Goal detail, including current-versus-target balance context.
- Added a deep link to Finance with the linked goal context and automatic focus on the Linked savings goals section.

### Financial Fortress presentation slice — delivered 2026-12-27

- Reframed the Finance route as a branded Financial Fortress command center without changing the server-owned finance contracts.
- Added a net-worth and monthly cash-flow hero with currency-separated ledgers, actual/pending/projected context and first-account onboarding guidance.
- Added quick actions for accounts and transactions, visible fortress signals and clearer dashboard/nav naming.
- Verified targeted frontend lint and the production SSG build; existing Vite chunk-size and dynamic-import warnings remain non-blocking.
- Verified targeted frontend lint, the production SSG build, backend syntax checks and diff checks.

### Career & Skills backend slice — delivered 2026-12-27

- Added server-owned Career records for skills, learning plans, certifications, applications, projects and milestones under `/api/v1/career`.
- Added owner/private versus shared/workspace visibility, editor-gated mutations and required optimistic-concurrency versions.
- Added bounded `GET /api/v1/career/summary` with capped skill progress, attention items, recent achievements, source IDs and stable deep links.
- Added deterministic milestone-to-task linking with a generation key so retries do not duplicate tasks or record links.
- Added the `LIFE_OS_CAREER` remote feature flag, server-only Firestore rules, account-deletion cleanup and isolation/redaction tests.
- Verified backend unit tests (34 passing), security emulator tests (43 passing), Firestore rules tests (32 passing), syntax checks and diff checks.

### Career source view and dashboard slice — delivered 2026-12-27

- Added a gated `/career` source view with live skills, learning plans, certifications, applications, projects and attention links.
- Added a bounded Career pulse card to Today with loading, empty and error states.
- Gated both navigation and direct route access on the `career` module preference plus `LIFE_OS_CAREER`.
- Kept application notes, interview feedback, compensation expectations and recruiter contacts out of the view summary.
- Verified targeted frontend lint and the production SSG build.

### Career preview-first mutation slice — delivered 2026-12-27

- Added preview and confirmation flows for Skill and Learning Plan creation; the server revalidates the preview key before writing.
- Added milestone-to-task preview and confirmation with deterministic task/link IDs and no writes during preview.
- Added Career UI controls for previewing and confirming source records and linked tasks.
- Verified backend unit tests (34 passing), security emulator tests (43 passing), targeted frontend lint, the production SSG build and diff checks.

### Career remaining record forms slice — delivered 2026-12-27

- Added preview-first forms for Certifications, Applications and Projects, using the same server-owned preview-key confirmation flow.
- Kept application notes, compensation expectations and recruiter contacts private by default and redacted them for other viewers even when an application is shared.
- Verified targeted frontend lint, the production SSG build, security emulator coverage and diff checks.

### Career version-aware edit and archive slice — delivered 2026-12-27

- Added preview-confirm edit flows that require the current record version and reject stale previews before writing.
- Added preview-confirm archive flows that stamp the archival actor/time and remove archived records from active Career lists and summaries.
- Added edit and archive controls to the Career source view while keeping application-sensitive fields owner-only in edit previews.
- Verified backend unit tests (34 passing), security emulator tests (43 passing), targeted frontend lint and the production SSG build.

## 13. Recommended next implementation slice

Career source records now support preview-first creation, version-aware editing and archival behind a feature flag. The next code change should improve recovery and auditability:

1. Add an owner-only archived-records view with restore previews and a bounded Career change history.

This sequence keeps the existing PlanCraftAI execution product working, validates the operating-system model with real multi-user data, and leaves enough room to adapt the domain contracts before adding the higher-complexity modules.

