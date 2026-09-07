# Find Your Church Palacios — Durable Project Handoff

Last verified: **2026-08-27** (America/Chicago)
Workspace: `C:\Users\micha\Desktop\El Roi Digital Ministries Codex Files\Find My Church Palacios`

This document is the continuity source for a fresh Codex task. Treat statements labeled **verified now** as current at the timestamp above; treat release evidence as a dated checkpoint, not proof that external state has remained unchanged. Never copy credentials from chat history into code, documentation, commands, screenshots, or reports.

## 1. Purpose and hard requirements

- Build the scalable **Find Your Church** platform, with Palacios as the first launch location, plus the **Community Ministry Hub** for events, registrations, church representatives, platform administration, exports, email, and scheduled operations.
- Preserve existing church workflows and production data. Do not redesign the architecture merely to complete a deployment task.
- Before every external write, explicitly verify the Firebase project/database/bucket/backend. Production is Firebase project `findyourchurch-24562`, named Firestore database `findyourchurchpal`; staging is `findyourchurch-staging-2026`, also using named database `findyourchurchpal`.
- Never deploy to production, modify production data, merge, push, rotate secrets, or send external email unless the current task explicitly authorizes that action. Prior authorizations do not carry into a new task.
- Never commit or display passwords, API keys, tokens, cookies, private keys, service-account files, or full Secret Manager values. Refer only to secret names and configuration locations.
- Preserve the premium green/gold visual identity. The product should feel high-end, simple, and easy to navigate; avoid broad unrelated redesigns.
- Email from `noreply@findyourchurchpalacios.org` must clearly say the mailbox is unmonitored and direct replies/questions to `support@findyourchurchpalacios.org`.
- Emails, PDFs, and XLSX exports should carry Find Your Church / El Roi Digital Ministries branding, state that the service is provided free of charge, and link to `https://elroidigital.org/donate.html`.

## 2. Current repository and external state

### Verified now (2026-08-27; recovery exercise included scoped external writes)

- Git branch: `codex/ai-listing-review`
- HEAD: `a4d7f0f1ec2f78fa29acc5850ff3cb0092de8575` (`Certify production AI listing review`)
- `origin/codex/ai-listing-review` points to the same commit. Remote: `https://github.com/michaelgatica/findyourchurch-palacios.git`.
- Working tree was clean before this handoff file was created. The handoff and recovery-documentation updates are the intended local changes from the recovery-certification task.
- Firebase CLI selection: `findyourchurch-staging-2026`. The active global GCloud project is `roi-personal-assistant`, while `.firebaserc` maps `default` to production. Never rely on either ambient target; pass and verify `--project` explicitly.
- Production runtime latest ready revision: `findyourchurch-palacios-build-2026-08-08-001`.
- Staging runtime latest ready revision: `community-hub-staging-build-2026-08-08-005`.
- Production Firestore `findyourchurchpal` is in `nam5`, with delete protection and point-in-time recovery enabled.
- Two production managed-backup schedules exist: daily 14-day and Sunday weekly 84-day retention. With explicit project targeting, 20 `READY` managed backups were listed. Backup `8c28bd31-3936-406e-b92e-7ed2bc0cfdc0` (snapshot `2026-08-27T17:22:43.448983Z`) restored successfully into isolated database `recovery-managed-20260827-1722`; verification passed and the recovery database was removed.
- Production Cloud Scheduler job `community-hub-registration-jobs-production` is `ENABLED`, runs every 15 minutes, timezone `America/Chicago`.
- `npm audit --omit=dev --json`: **7 moderate, 0 high, 0 critical** production advisories.
- No application build, deployment, production-document mutation, secret change, scheduler change, or outbound email occurred in the 2026-08-27 recovery task. The only scoped external writes created and then removed the isolated recovery database.

### Dated production release checkpoint (verified 2026-08-08; recheck before relying on it)

- Production App Hosting revision `findyourchurch-palacios-build-2026-08-08-001` served source commit `db64d5c321f7de26a6c391b1c9b7745b539349aa` at 100% traffic.
- Firestore rules were explicitly deployed for the AI-review release; indexes were intentionally unchanged.
- Guarded production acceptance session `20260808143854` passed 9/9 scenarios and exact test-record cleanup passed. The temporary App Check debug token was revoked.
- A controlled safe church update auto-approved; an unsafe update remained pending and did not change the public listing.
- Homepage, directory, events, portal sign-in, admin sign-in, `robots.txt`, and sitemap returned 200 without observed browser console errors.
- TypeScript, deterministic suites, lint, and the production build passed. Lint retained one nonblocking warning in `src/components/site-header.tsx` concerning `window.location.assign`.
- The release did **not** merge into `main`. `main` has historically been stale/diverged and must not be treated as the deployed source without a fresh comparison.

## 3. Architecture and configuration

- **Application:** Next.js App Router, React, TypeScript. Public directory/church/events/registration routes, representative portal, and platform-admin routes live under `src/app`.
- **Data/auth:** Firebase Authentication, Firebase Admin SDK, named Firestore database `findyourchurchpal`, and Firebase Storage.
- **Hosting:** Firebase App Hosting backed by Cloud Run.
  - Production canonical site: `https://findyourchurchpalacios.org`
  - Production backend: `findyourchurch-palacios`
  - Staging URL: `https://community-hub-staging--findyourchurch-staging-2026.us-central1.hosted.app`
  - Staging backend: `community-hub-staging`
- **Production Storage:** `findyourchurch-24562.firebasestorage.app`
- **Staging Storage:** `findyourchurch-staging-2026.firebasestorage.app`
- **Email:** SMTP configuration is in App Hosting environment configuration. Production currently identifies the Namecheap/Stellar Plus host `premium43-1.web-hosting.com` on port 465, with sender `noreply@findyourchurchpalacios.org` and support reply-to. Mailbox forwarding behavior is external to the application; direct provider receipt previously demonstrated app delivery even when forwarding was unreliable.
- **Operations:** Google Cloud Logging, Error Reporting, and Monitoring. Project documentation records 13 alert policies and three email notification channels. Reverify channel health and thresholds before launch claims.
- **App Check:** reCAPTCHA Enterprise; production configuration says enforced. Reverify valid-client telemetry and enforcement after any new runtime revision.
- **Backups/recovery:** Firestore PITR and delete protection are active; managed schedules target daily 14-day retention and weekly Sunday 84-day retention. Storage soft delete is seven days. The 2026-08-27 managed-backup restore certification passed: 15 top-level collection identities were present, durable collection counts matched, the only source/restore delta was 26 post-snapshot `operationalEvents`, representative church/location identities and field counts matched, and all 27 restored composite indexes were `READY`.
- **Scheduler:** registration jobs every 15 minutes in Central Time. A separate listing-verification job/endpoint is intentionally preserved.
- **Primary config files:** `.firebaserc`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `storage.rules`, `apphosting.yaml`, `apphosting.staging.yaml`, `.env.example`.
- **Production secret names:** `FYC_PROD_FIREBASE_API_KEY`, `FYC_PROD_OPENAI_MODERATION_API_KEY`, `FYC_PROD_SMTP_PASSWORD`, `FYC_PROD_REGISTRATION_TOKEN`, `FYC_PROD_EXPORT_SIGNING`, `FYC_PROD_SCHEDULER_TOKEN`, `FYC_PROD_LISTING_VERIFICATION_TOKEN`.
- **Staging secret names:** corresponding `FYC_STAGING_*` entries, including Firebase API, OpenAI moderation, SMTP, registration/export/scheduler/listing-verification tokens, and the QA password. Values belong only in Secret Manager or approved ignored local configuration.

## 4. Verified completed implementation

### Community Ministry Hub

- Event create/edit/publish/cancel flows and registration configuration: `src/lib/services/event-management-service.ts`, `src/lib/validation/event-management.ts`, `src/lib/repositories/firebase-event-admin-repository.ts`, `src/app/portal`, `src/app/admin`, and public event routes in `src/app`.
- Registration, capacity, waitlists, management links, check-in, report/export, scheduler, cleanup, platform moderation, and category operations are implemented across `src/lib/services`, `src/lib/repositories`, `src/app/portal`, and `src/app/admin`.
- Firestore and Storage access controls are in `firestore.rules` and `storage.rules`; composite indexes are in `firestore.indexes.json`.
- Operating limits are centralized in `src/lib/community-hub-limits.ts`.

### Central-time event fix

- Wall-clock form values are converted from `America/Chicago` (or the selected IANA zone) to UTC ISO by `zonedWallTimeToUtcIso` in `src/lib/date-time.ts` and used by `combineDateTime` in `src/lib/validation/event-management.ts` for event and registration dates.
- `src/components/portal/event-editor-form.tsx` converts stored UTC values back to Central Time for date/time inputs; the new-event default date no longer uses a naive UTC ISO slice.
- `src/lib/services/event-management-service.ts` copies validated `startsAt`/`endsAt` strings directly into the event record. `src/lib/repositories/firebase-event-admin-repository.ts` queries/sorts those values and does not reconvert them. No second naive conversion was found in that write path.
- One-time inspection/repair tooling exists at `scripts/repair-event-timezones.ts`. It must be dry-run and explicitly scoped before any write; never infer intended historical wall times without evidence.

### AI-assisted church listing review

- Core moderation and bounded auto-clear workflow: `src/lib/services/church-update-ai-review-service.ts`.
- Durable queue/result storage: `src/lib/repositories/firebase-update-ai-review-repository.ts`.
- Submission and approval integration: `src/lib/services/church-update-service.ts`, `src/lib/services/church-update-approval-service.ts`.
- Types/rules/tests: `src/lib/types/directory.ts`, `firestore.rules`, `scripts/test-church-update-ai-review.ts`, `tests/production-acceptance/full-workflow.spec.ts`, `tests/production-acceptance/helpers.ts`.
- Design record: `docs/community-ministry-hub-ai-review-plan.md`.
- Production and staging `AI_LISTING_REVIEW_MODE` are `auto_clear`; provider key references are in App Hosting Secret Manager configuration.
- Decision: AI is **not** a superadmin. The trusted server workflow can auto-approve an eligible update only after moderation returns clear and deterministic eligibility checks pass. Unsafe, uncertain, unavailable, protected-field, image-unavailable, or failed auto-approval cases remain `pending_review` and notify the human owner. New church access claims remain human/admin approval.
- Rationale: keep existing authorization/audit boundaries and fail closed without giving an external model direct database privileges.

### Images, church logos, and portal visuals

- Bounded image decoding/dimension checks use Sharp in `src/lib/validation/image-dimensions.ts` and the church/event upload validation paths. Logo presentation uses square, cropped rendering instead of stretching.
- Directory/profile logo rendering: `src/components/church-card.tsx`, `src/components/church-profile-view.tsx`.
- Representative navigation/shell premium treatment: `src/components/portal/representative-nav.tsx`, `src/components/portal/representative-shell.tsx`, `src/app/premium.css` and shared styles.

### Email and branded exports

- Delivery and failure-resilient notification logic: `src/lib/services/notification-delivery.ts`, `src/lib/services/notification-service.ts`, `src/lib/services/email-service.ts`.
- Listing changes and review actions persist even if optional notification delivery fails; failures remain observable/retriable rather than rolling back the durable action.
- Report/export generation and email paths are in the report/export services under `src/lib/services`; branded PDF/XLSX and donation messaging were added in the premium launch work.

### Managed-backup recovery certification

- Gmail alert thread `1a0286a3560f74b7` reported that the production `firestore.googleapis.com/storage/backups_storage_bytes` metric was absent beginning 2026-08-22; resolved message `1a03d1075cd36d91` closed the incident on 2026-08-26 after four days.
- Explicit `--project=findyourchurch-24562` inventory on 2026-08-27 found 20 `READY` backups. This matters because the ambient GCloud project is unrelated; a backup-list command without the explicit project can produce a false zero-result conclusion.
- Managed backup `projects/findyourchurch-24562/locations/nam5/backups/8c28bd31-3936-406e-b92e-7ed2bc0cfdc0`, snapshot `2026-08-27T17:22:43.448983Z`, restored to isolated database `recovery-managed-20260827-1722` from `2026-08-27T20:30:54.286723Z` through `2026-08-27T20:42:44.966600Z`.
- Source and recovery both contained the same 15 top-level collection identities. All current durable business/log collection counts matched except `operationalEvents` (`8439` current versus `8413` at the backup snapshot), an expected 26-record increase after the snapshot.
- Representative `churches/agape-family-outreach-church` and `locations/palacios-texas` documents matched identity and field counts (58 and 10). All 27 recovery composite indexes were `READY`.
- The recovery database inherited delete protection. After verification, its exact name, UID `e4a49dfd-b00f-4150-b04c-4b1fdc123309`, source backup, and completed state were checked again; delete protection was disabled only on that database, and it was removed at `2026-08-27T20:45:16.529163Z`.
- Final inventory contains only production source database `findyourchurchpal`; its delete protection and PITR remain enabled. The restored backup and schedules remain intact.
- A separate 27-second website-unavailable incident on 2026-08-26 was already resolved. On 2026-08-27 the canonical homepage, directory, events, `robots.txt`, and sitemap each returned HTTP 200.

## 5. Important decisions and user preferences

- Michael is the platform owner and human escalation recipient; project instructions use `michaelgatica@elroidigital.org` for pending approvals. Support goes to `support@findyourchurchpalacios.org`.
- Routine listing updates should not all require human review. The AI provider may clear bounded, safe updates; anything uncertain or outside eligibility must go to Michael. Names, addresses, URLs, logos, and photos should not be categorically forced to human review if the implemented deterministic/media checks can safely clear them, but the system must fail closed when evidence is incomplete.
- Initial church-access claims remain human approved. Churches can have an additional authorized representative while primary ownership/transfer remains controlled.
- The owner previously approved App Check enforcement at launch, accepted the then-known moderate dependency risk, and reported that native Windows Narrator testing passed. Preserve the evidence but revalidate or obtain fresh acceptance if launch policy requires current sign-off.
- The owner previously waived rotation of an SMTP credential supplied through chat. Do not expose or retrieve that value from history; use the existing Secret Manager binding. A future security review may still recommend rotation.
- A prior production push/deployment was explicitly authorized and completed. That is historical authorization only.

## 6. Known risks, bugs, and workarounds

1. **Ambient CLI targets can produce false environment conclusions.** Firebase currently selects staging, GCloud currently selects `roi-personal-assistant`, and `.firebaserc` maps `default` to production. Every Firebase/GCloud command must pass and print the intended project/database/bucket/backend. The 2026-08-27 explicit production query found 20 ready backups even though the prior checkpoint reported none.
2. **`main` is stale/diverged.** Production has been deployed from feature/release branches. Compare `main...codex/ai-listing-review` carefully and prepare a reviewed merge; do not blindly reset or merge.
3. **Staging fixture drift.** The hosted staging smoke script contains a hardcoded expectation for “Staging Published Family Night”; it failed after the large staging dataset was mutated even though browser checks showed healthy routes and 60 current events. Replace hardcoded identity with deterministic seeded IDs/data before relying on that script.
4. **Environment-blocked local acceptance paths.** Phase 3/4 live/local scripts previously referenced an obsolete service-account file path in ignored `.env.local`. Fix the ignored local pointer or use approved application-default credentials; never commit a service-account file.
5. **Java availability.** Firebase emulator tests were blocked in one 2026-08-08 session because Java was unavailable, although earlier certification had passed them. Verify Java before claiming a new full-suite pass.
6. **Search Console follow-up.** Structured-data performer/offers corrections were deployed in the August release series, but Search Console recrawl/validation remains external follow-up. Do not mark resolved solely from code.
7. **Moderation provider dependency.** AI review intentionally fails closed to human review on provider/configuration/media errors. Monitor queue age, provider failures, and notification failures.
8. **Stale code comment.** The comment above `scheduleChurchUpdateAiReview` in `src/lib/services/church-update-ai-review-service.ts` says the review never changes `pending_review`, while `auto_clear` now can call the trusted approval service. Runtime behavior/tests are authoritative; update the comment in a future code task.
9. **Dependency advisories.** Current audit has seven moderate production advisories, with none high/critical. Record exact paths and owner acceptance in any release decision; do not use forced or unsupported overrides.
10. **Documentation encoding.** Some older documentation output has shown mojibake punctuation. This is cosmetic but should be cleaned when those documents are next edited.

## 7. Test and deployment commands

- Use `package.json` as the authoritative script catalog. Key scripts include TypeScript (`npx tsc --noEmit`), event/directory/registration/report/scheduler/platform/staging/security/emulator/Storage tests, hosted smoke/accessibility/SEO/performance checks, production-guarded acceptance, AI review tests, lint, build, audit, and event-time repair.
- Deployment procedures and guardrails are in:
  - `docs/community-ministry-hub-production-deployment.md`
  - `docs/community-ministry-hub-rollback.md`
  - `docs/community-ministry-hub-launch-readiness.md`
  - `docs/community-ministry-hub-staging-qa.md`
  - `docs/community-ministry-hub-security-acceptance.md`
  - `docs/launch-checklist.md`
- Staging auto-deployment and production manual rollout behavior have changed across phases. Inspect current App Hosting backend repository/branch settings and the runbook before pushing. Never assume a push is harmless.
- For any external mutation, print/verify the project, database, bucket, backend, URL, and intended record prefix first. Use deterministic test records and exact cleanup.

## 8. Prioritized remaining work

1. **Best next action:** repair the staging hosted-smoke fixture so it uses deterministic seeded records rather than a mutable event title; rerun the focused hosted suite.
2. Run a fresh full regression/acceptance cycle only when an actual code/config release is planned: first restore Java/credential prerequisites, then report passed/failed/skipped/environment-blocked exactly.
3. Reconcile the release branch with stale `main` through a reviewed PR. Document commit range, migrations, indexes/rules, environment variables, secrets, scheduler jobs, deployment order, and rollback compatibility. Do not merge or push without current authorization.
4. Revalidate App Check telemetry/enforcement, Monitoring channels/policies, SMTP provider delivery/bounce limits, Scheduler, canonical DNS/TLS, Search Console, and managed backups immediately before production approval.
5. Review the seven moderate advisories with exact dependency paths and current upstream fixes. Apply only supported nonbreaking updates; otherwise refresh documented owner acceptance and remediation dates.
6. Perform a real post-release Central Time create/edit check before running any historical event-time repair. Dry-run `scripts/repair-event-timezones.ts`, review each candidate with the owner, back up first, and use idempotent scoped writes.
7. Low-priority cleanup: correct the stale AI scheduling comment and documentation encoding when a code/docs task authorizes those changes.

## 9. Continuation instructions for the next Codex task

1. Read this file completely, then read any `AGENTS.md` (none was found on 2026-08-27) and only the runbooks relevant to the new request.
2. Start read-only: run `git status --short --branch`, `git rev-parse HEAD`, `git log -n 10`, inspect the requested diff, and reverify Firebase/GCloud identifiers. Preserve unexpected user work.
3. State which facts are current observations versus dated evidence. Do not claim a test, email, backup, alert, browser workflow, or deployment passed unless it actually ran in the current or explicitly cited session.
4. Keep scope narrow. Do not resume every historical request in the conversation; follow the newest explicit objective.
5. Do not read secrets back from chat or clipboard. Use configured Secret Manager references and redact command output.
6. Before production work, obtain explicit current authorization and follow the production runbook stage by stage with rollback gates. Never merge into `main` or push unless expressly authorized.
7. After changes, run proportionate tests, inspect `git diff --check`, list exact changed files, and leave a clean working tree only if the task asks for commits.
