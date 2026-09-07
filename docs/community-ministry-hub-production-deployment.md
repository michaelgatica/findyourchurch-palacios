# Community Ministry Hub Production Deployment Plan

Prepared July 14, 2026. The owner later authorized a guarded remediation rollout, not a general launch. Production App Hosting revision `findyourchurch-palacios-build-2026-07-14-001`, required indexes, Secret Manager bindings, SMTP, TTL, monitoring, recovery controls, App Check enforcement, and a paused Cloud Scheduler job are now in place. No merge to `main`, broad data migration, registration opening, Scheduler enablement, or sitemap submission was performed.

## Release Gate

The current certification recommendation is **CONDITIONAL GO for a controlled production deployment window**. Registrations remain closed. A deployed remediation revision, passing build, owner-risk acceptance, or staging rollout is not permission to merge, enable Scheduler, or open registrations.

Required approvals:

- Launch owner approves the release window and final requirement traceability.
- The launch owner has accepted the 9 moderate dependency advisory nodes with controls through August 14, 2026; reopen the gate if advisory severity or exposure changes.
- Ministry operations has certified all 15 provider messages and the reserved-domain SMTP 550 failure path. Credential binding, sender, delivery, authentication headers, attachments, and account limits are verified; credential rotation remains owner-waived.
- Accessibility/QA owner has reported the documented native Windows Narrator/Chrome listening matrix passed.
- Operations has verified PITR, Storage soft delete, schedules, protected export/import recovery, and—on August 27, 2026—a scheduled managed-backup restore in an isolated database with exact cleanup.
- Release owner must approve the merge/release window and the exact production rules/app revision before any remaining deployment step.
- A second operator verifies the production project, database, bucket, backend, and canonical hostname before every external write.

## Canonical Host And Redirect Policy

The intended production canonical origin is `https://findyourchurchpalacios.org` using HTTPS and the non-`www` host. Apex DNS, TLS, and App Hosting mapping were verified active on July 14, 2026. The required `www` A/TXT records resolve publicly, and App Hosting reports active host, ownership, and certificate state with reconciliation complete. HTTPS requests to `/`, `/churches`, and `/community-events` return path-preserving 308 redirects to the canonical host.

Production redirect policy:

- Redirect `http://findyourchurchpalacios.org/*` permanently to the same path/query on `https://findyourchurchpalacios.org/*`.
- Redirect `https://www.findyourchurchpalacios.org/*` permanently to the non-`www` HTTPS host.
- Redirect Firebase/App Hosting default domains to the canonical host when the hosting platform supports the mapping without breaking health checks.
- Preserve the legacy `/churches/{churchSlug}` route as a permanent redirect to `/{state}/{city}/{churchSlug}`.
- Preserve legacy claim paths and redirect to the matching canonical claim path.
- Redirect any duplicate event route to the single `/events/{eventSlug}` path.
- Do not configure or claim `findyourchurch.org` for this launch unless it is separately verified and approved.

Staging must continue to use its own hosted URL, staging canonical values, and global `noindex`; it must never claim the production origin.

Completed DNS and App Hosting handoff:

- the old `www CNAME findyourchurchpalacios.org` was removed;
- `www A 35.219.200.0` is published;
- the App Hosting ownership TXT is published without copying the claim value into this runbook;
- `HOST_ACTIVE`, `OWNERSHIP_ACTIVE`, and `CERT_ACTIVE` are verified, and the 308 preserves tested paths.

App Check rollout order completed successfully: all 27 indexes became `READY`, the App Check-enabled revision served successfully, reCAPTCHA Enterprise token exchange returned HTTP 200, and Firestore, Storage, and Authentication were switched to `ENFORCED`. An unattested request is rejected and an attested browser request reaches normal Authentication validation. Revert to `UNENFORCED` only under the documented rollback trigger if legitimate clients are blocked.

Every sensitive App Hosting value now uses a versioned Secret Manager reference with runtime access limited to the App Hosting compute identity. Six production secrets cover the Firebase client key, SMTP password, registration token, export signing key, Scheduler token, and listing-verification token. Continue to avoid printing or copying values during release operations.

## Production Firebase And Hosting Identifiers

Verified production identifiers are project `findyourchurch-24562` (number `443706380375`), database `findyourchurchpal` in `nam5`, bucket `findyourchurch-24562.firebasestorage.app`, App Hosting backend `findyourchurch-palacios` in `us-central1`, and web app `1:443706380375:web:e2f1c184b87865e003d312`. Re-read them from the approved project before every later production write; do not rely on this record alone.

Every external command must provide an explicit production project/configuration after approval. Abort if the CLI-selected project, command `--project`, App Hosting backend, database, or bucket disagree.

## Required Environment Variables

Non-secret production values:

- `APP_ENV=production`.
- `NEXT_PUBLIC_APP_ENV=production`.
- `NEXT_PUBLIC_SITE_URL=https://findyourchurchpalacios.org`.
- `NEXT_PUBLIC_ACTIVE_MARKET_KEY=palacios`.
- `NEXT_PUBLIC_ENABLE_DONATIONS` and the approved donation target/path.
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`.
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`.
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`.
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`.
- `NEXT_PUBLIC_FIREBASE_APP_ID`.
- `NEXT_PUBLIC_FIREBASE_DATABASE_ID=findyourchurchpal`.
- `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=false`.
- `FIREBASE_PROJECT_ID`.
- `FIREBASE_STORAGE_BUCKET`.
- `FIREBASE_DATABASE_ID=findyourchurchpal`.
- `PRODUCTION_FIREBASE_PROJECT_ID` matching the approved production project.
- `EMAIL_PROVIDER=smtp` or the approved supported provider.
- `EMAIL_FROM=noreply@findyourchurchpalacios.org`, approved administrator recipients, and `SMTP_REPLY_TO=support@findyourchurchpalacios.org`.
- `SMTP_HOST` and `SMTP_PORT` when SMTP is used.
- `RETENTION_JOB_ENABLED=true` only after the cleanup schedule and retention policy are approved.
- `NEXT_PUBLIC_GA_MEASUREMENT_ID` and `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` only when approved.
- `NEXT_PUBLIC_APP_CHECK_SITE_KEY` and `APP_CHECK_ENFORCEMENT_MODE=enforced`.
- `GOOGLE_CLOUD_OPERATIONS_ENABLED=true`.

## Required Secrets

Store secrets only in the production provider's secret manager. Use production-specific names and versions; never reuse the staging values.

- Firebase client API key if managed as an App Hosting build/runtime secret.
- `REGISTRATION_TOKEN_SECRET`.
- `EXPORT_SIGNING_SECRET`.
- `REGISTRATION_JOBS_CRON_SECRET`.
- `LISTING_VERIFICATION_CRON_SECRET` if the existing listing-verification job is enabled.
- `SMTP_USER` and `SMTP_PASSWORD`, or `RESEND_API_KEY` for the approved alternative.
- Google Cloud Monitoring, Error Reporting, and Cloud Logging use managed project identity and do not require a third-party DSN.
- Any explicit Firebase Admin private credential only if managed identity cannot be used. Prefer the App Hosting service account; do not upload a service-account JSON without a reviewed need.

Before deploy, verify secret bindings and service-account access by name/version only. Do not print secret values.

## Firestore Collections And Storage Paths

New Community Ministry Hub collections:

- `events` and sanitized `publicEvents`.
- `eventCategories` and `eventReports`.
- `eventRegistrations`.
- `eventRegistrationConfigurations` and `eventFormVersions`.
- `eventRegistrationCounters` and `eventRegistrationConfirmations`.
- `eventRegistrationTokens`, `eventRegistrationIdempotency`, and `eventRegistrationRateLimits`.
- `eventExports`.
- `eventScheduledJobs` and `operationalLocks`.
- `operationalEvents`.

New Storage paths:

- Public, non-listable flyers: `churches/{churchId}/events/{eventId}/flyer/{fileName}`.
- Private server-only exports: `private/event-exports/{churchId}/{eventId}/{fileName}`.

All writes to these paths are trusted-server operations. Do not enable direct browser writes for launch.

## Required Indexes

Deploy the 27 composite indexes in `firestore.indexes.json` to the approved production database and wait until every required index is `READY` before deploying queries that need it.

Remediation checkpoint, July 14, 2026: all 27 indexes were created explicitly in `findyourchurch-24562/findyourchurchpal` and reached `READY`. Live probes identified and closed two ascending event-query gaps: `events(status, startsAt ASC)` and `events(churchId, status, startsAt ASC)`. Public homepage, event-listing, directory, and church-profile probes no longer reproduce the missing-index Server Components failure; the production uptime metric subsequently reported passing checks from all probers.

Coverage includes:

- Four `publicEvents` status/visibility/was-published/start-date and church-scoped combinations.
- Three event dashboard status/type/date combinations plus audience-tag/date query.
- Category group/sort and report status/date queries.
- Event form version query.
- Twelve registration event/status/name-prefix/search-prefix/date/order combinations.
- Two scheduled-job due/event-status combinations.
- Operational-event severity/date query.

Do not add speculative indexes in the deployment window. Add only an index required by an actual application query, verify it in staging, and update the committed file first.

## Required Scheduler Jobs

Community Hub dispatcher:

- Endpoint: `POST /api/jobs/registration`.
- Recommended starting cadence: every 15 minutes.
- Time zone: `America/Chicago`.
- Authentication: production-only `REGISTRATION_JOBS_CRON_SECRET` in the expected private header or an approved stronger service identity that the route supports.
- Environment guard: production marker must match the production application.
- Jobs dispatched: closing report, pre-event report, daily digest, event reminder/fan-out notice, export/token cleanup, and registration-retention cleanup.
- Alert if two consecutive invocations fail or no successful completion appears for 45 minutes.

Existing listing verification, if retained:

- Endpoint: `POST /api/jobs/listing-verifications`.
- Use a separate `LISTING_VERIFICATION_CRON_SECRET` and preserve its existing schedule/ownership.
- Do not replace or delete this existing workflow as part of the Community Hub launch.

Create jobs paused, validate configuration, invoke once with controlled records, then enable only after application and secrets are ready.

## SMTP And DNS Work

Before production:

- Use the certified Namecheap Shared Hosting Mail SMTP service. The launch owner waived credential rotation; create the production secret version only through a private secret channel and never copy the value into source, docs, or terminal evidence.
- Verify `EMAIL_FROM=noreply@findyourchurchpalacios.org`, `SMTP_REPLY_TO=support@findyourchurchpalacios.org`, the administrator-recipient list, and provider credential binding.
- Configure and verify SPF and DKIM for the sender domain; approve DMARC policy/monitoring and return-path/bounce handling.
- Ensure links generated in registration, management, reminder, report, claim, update, and listing-verification email use the production canonical origin.
- Send one controlled registration confirmation, one church-administrator notification, and one small PDF/XLSX report to approved recipients.
- Verify sender/reply-to, mailbox receipt, attachment integrity, provider message ID, staging/production link correctness, redaction, and bounce/failure recording.
- Never use church or registrant production addresses for the deployment test without explicit approval.

Every noreply message must contain: “This mailbox is not monitored. Please send replies or questions to support@findyourchurchpalacios.org.” The application now applies that requirement centrally to both text and HTML and fails configuration validation when the noreply Reply-To differs.

## Event timezone remediation and logo consistency — August 7, 2026

The production App Hosting revision `findyourchurch-palacios-build-2026-08-07-003` serves commit `c79671ba7de2a8c9ab1e21e0d8c654dd7e27e04e`, including the Central-time event-editor fix, premium representative portal/sidebar, and contained square logo previews. Event wall-clock inputs are converted with the IANA zone `America/Chicago` before validation is persisted, including registration-open and registration-close values. The write path was audited through `saveEventEditorSubmission` → `createManagedEvent`/`updateManagedEvent` → the Firestore repository: after validation, `startsAt`, `endsAt`, and registration timestamps are copied without another date conversion.

The guarded production acceptance session `20260807052306` passed raw Firestore timestamp assertions after both event creation and event editing, including the Central daylight-saving conversion. A later supplementary session reached the report-email stage but timed out waiting for the success redirect; it was cleaned up and must not be treated as a complete email recertification.

Church logos are validated before upload for both public submissions and representative edits: PNG/JPG/WebP, 8 MB or less, 256–2048 pixels per side, and a 1:1 aspect ratio within 5%. The public directory and profile render logos inside a fixed green/gold square frame with `object-fit: contain`; legacy `logoSrc` and current `logoUrl` values are normalized to the same display path.

### One-time pre-fix event repair

Use `scripts/repair-event-timezones.ts` only after reviewing a dry run. It is guarded to the approved Firebase projects, defaults to read-only, requires an explicit confirmation phrase for writes, and refuses broad writes without a creation-time cutoff. It records an idempotency marker per repaired event and updates the existing `publicEvents` projection without touching registrations.

```powershell
$env:FIREBASE_PROJECT_ID = "findyourchurch-staging-2026"
$env:FIREBASE_DATABASE_ID = "findyourchurchpal"
npx tsx scripts/repair-event-timezones.ts --before-created-at=2026-08-07T00:00:00.000Z --limit=500
```

Review every candidate and confirm the cutoff represents the last known bad release. Test the same command against staging first. Only then, with a separately recorded production approval and an exact cutoff, use:

```powershell
$env:FIREBASE_PROJECT_ID = "findyourchurch-24562"
$env:FIREBASE_DATABASE_ID = "findyourchurchpal"
npx tsx scripts/repair-event-timezones.ts --before-created-at=<reviewed-cutoff> --limit=500 --apply --confirm=REPAIR-CENTRAL-EVENT-TIMES
```

No production repair has been applied by this rollout. Do not repair records already saved with the corrected conversion, and preserve the dry-run output with the release record.

## Approved Backup And Storage Recovery Configuration

Staging evidence supports this production recommendation, but these commands are preparation only. Replace the placeholder with the separately verified production project and stop if it does not equal the approved deployment-window project:

```powershell
$productionProject = '<verified-production-project>'
firebase firestore:backups:schedules:create --project $productionProject --database findyourchurchpal --recurrence DAILY --retention 14d
firebase firestore:backups:schedules:create --project $productionProject --database findyourchurchpal --recurrence WEEKLY --day-of-week SUNDAY --retention 12w
gcloud storage buckets update gs://<verified-production-bucket> --project $productionProject --soft-delete-duration=7d --no-versioning
```

Record the first completed backup name, location, completion time, restore principal, and a non-destructive restore/clone check before launch. Seven-day soft delete protects flyers while avoiding long-lived noncurrent versions of private exports. Export objects must still follow their shorter application retention and must never be made public. Rules and indexes recover from the reviewed repository files.

## Approved Google Cloud Operations Configuration

Reproduce the tested staging design in production during the approved window: one HTTPS uptime check, the 12 safe log-based metrics, 13 alert policies, and three verified email notification channels. The policies implement the owner-supplied critical/high/warning thresholds. Alert payloads may include correlation IDs, job type, severity, and counts only; they must exclude registration answers, recipient lists, children/medical data, addresses, tokens, and secrets. Trigger and receive one controlled alert before registrations open.

## Exact Deployment Order And Rollback Gates

1. **Confirm launch approval.** Verify the signed GO record. Rollback gate: if approval is absent or ambiguous, stop before any external write.
2. **Confirm risk acceptance.** Attach the dependency, App Check, accessibility/browser, monitoring, backup, retention, and SMTP decisions. Rollback gate: unresolved blocking risk means stop.
3. **Schedule the deployment window.** Name incident commander, operator, reviewer, ministry operations contact, and observation window. Rollback gate: missing coverage means reschedule.
4. **Back up Firestore.** Complete and record the managed backup/export. Rollback gate: failed/unreadable backup means stop.
5. **Confirm Storage backup considerations.** Record versioning/soft-delete/retention and recovery expectations for flyers/exports. Rollback gate: unknown recovery ownership means stop.
6. **Verify production secrets.** Confirm names, versions, service-account access, and staging/prod separation without printing values. Rollback gate: missing or shared staging secret means stop and rotate.
7. **Verify the canonical domain.** Confirm DNS, TLS, App Hosting mapping, HTTPS, non-`www`, default-domain, legacy, and duplicate-route policies. Rollback gate: incorrect domain mapping means keep old site serving.
8. **Verify SMTP domain.** Confirm provider, SPF, DKIM, DMARC decision, sender, reply-to, bounce path, and controlled recipients. Rollback gate: failed domain/provider check means keep email disabled.
9. **Verify scheduler configuration.** Prepare paused jobs, endpoint, cadence, time zone, secret/service identity, and alert ownership. Rollback gate: missing auth/alerts means do not enable.
10. **Deploy Firestore indexes.** Target only the approved production project/database. Rollback gate: command target mismatch means abort; index creation itself is additive and normally left in place on application rollback.
11. **Wait for indexes to become ready.** Confirm all 27 required composite indexes report ready. Rollback gate: failed/stuck required index means stop before application deployment.
12. **Deploy Firestore rules.** Reconfirm project/database and deploy the reviewed rules only. Rollback gate: immediately run public/admin rules probes; restore the prior rules if existing reads break or data becomes overexposed.
13. **Deploy Storage rules.** Reconfirm project/bucket and deploy reviewed rules only. Rollback gate: run public flyer/private export/cross-church probes; restore prior secure rules or close file workflows on failure.
14. **Deploy server application or functions.** Deploy the approved backend revision with production environment bindings. Rollback gate: on config validation, startup, auth, or data-access failure, send traffic to the previous compatible revision and keep registrations/email/jobs paused.
15. **Deploy hosting.** Attach the approved canonical domain and redirects without changing unrelated production sites. Rollback gate: restore previous hosting revision/domain mapping if homepage/directory/legacy routes fail.
16. **Configure App Check.** Apply the approved enforcement or monitor-first plan. Rollback gate: if valid clients are blocked, revert to the approved monitoring state—not an undocumented disabled state.
17. **Configure SMTP.** Bind the approved provider and sender configuration but keep broad outbound automation paused. Rollback gate: provider/config validation failure returns email to non-delivering mode.
18. **Configure Cloud Scheduler.** Create/update jobs in paused state and verify auth. Rollback gate: unauthorized response, wrong environment, or unexpected duplicate means keep jobs paused and rotate the secret if needed.
19. **Run public smoke tests.** Use controlled routes/records. Rollback gate: homepage, directory, church, event, flyer, registration privacy, canonical, robots, or sitemap failure restores prior application/hosting.
20. **Run representative smoke tests.** Verify sign-in, church scope, existing event, registration, flyer, PDF/XLSX, and cross-church denial. Rollback gate: any isolation failure immediately closes registrations and restores the prior release/rules.
21. **Run platform-admin smoke tests.** Verify events, reports, categories, operations, and ordinary-representative denial. Rollback gate: admin lockout pauses launch; privilege expansion triggers immediate rollback.
22. **Test one controlled registration.** Confirm capacity/counters/idempotency and cancel/remove the controlled record through the supported process. Rollback gate: oversubscription, duplication, or counter drift closes registrations and rolls back.
23. **Test one controlled email.** Confirm sender, production links, redaction, logs, and receipt. Rollback gate: keep email disabled and do not open registrations that require confirmations.
24. **Test one scheduler invocation.** Invoke the paused job manually with controlled work, repeat it, and confirm no duplicate. Rollback gate: keep Scheduler paused on auth/idempotency/log failure.
25. **Verify monitoring.** Confirm alert delivery, dashboards/logs, owners, and manual fallbacks. Rollback gate: no alert path means do not open registrations.
26. **Open registrations.** Enable only approved events in a small controlled sequence. Rollback gate: rising failures/counter inconsistency closes affected registrations first, then rolls back if systemic.
27. **Submit sitemap.** Submit only after canonical host, robots, sitemap exclusions, and production domain are verified. Rollback gate: remove/correct submission if private/unlisted/tokenized routes appear.
28. **Begin post-launch observation.** Staff the agreed window and review registration, email, scheduler, export, auth-denial, Storage, and configuration signals. Rollback gate: use the trigger table in the rollback runbook.

## Post-Deployment Controlled Smoke Checklist

- [x] Homepage loads on canonical HTTPS with no production/staging confusion.
- [x] Directory count and filters match published churches.
- [x] Canonical church page and legacy redirect work.
- [x] Events listing excludes draft/unlisted/private records; the controlled production draft stayed private.
- [x] Production publication/flyer passed; cancelled-event and missing-flyer behavior passed on the identical staged revision.
- [x] Representative signs in with the controlled account and sees only its church.
- [x] Representative creates one controlled draft event and removes it through the approved cleanup path.
- [x] One controlled registration confirms capacity, counter, confirmation page, and management link.
- [x] Confirmation email arrives with correct sender and canonical production links.
- [x] Registration dashboard and detail show only the controlled church/event.
- [x] Controlled PDF and XLSX exports generate and download privately in production; formula/expiration controls passed on the identical staged revision.
- [x] Platform admin opens events, moderation, category management, and operations readiness.
- [x] Ordinary representative remains denied from platform-admin routes.
- [x] Authorized Scheduler invocations succeed; unauthorized, wrong-environment, and repeat requests fail safely or produce zero duplicate work.
- [x] Monitoring records controlled success/failure evidence without sensitive payloads; fresh uptime points pass.

Use only controlled test records. Do not use real registrant, child, medical, allergy, emergency-contact, or complete-address data in deployment smoke tests.

## Prelaunch Blocker Closure Record — July 14, 2026

- Decision: **CONDITIONAL GO for the controlled deployment window**. No merge, additional release deployment, Scheduler enablement, or registration opening is authorized by this record.
- Full SMTP: session `20260714-154026` delivered all 15 Community Hub templates to the approved Gmail mailbox. PDF/XLSX attachments opened, sender authentication passed, production links were constrained to the canonical host, the support Reply-To and unmonitored notice were present, and a reserved invalid-domain recipient was rejected with sanitized SMTP 550.
- Firestore recovery: current export `gs://findyourchurch-24562-firestore-backups/exports/prelaunch-20260714T203054Z` imported into isolated database `recovery-export-20260714-2031`; 42 churches and 1 location matched source counts and representative documents matched. The recovery database was deleted after an exact identifier check. Keep the protected export. The scheduled managed-artifact restore follow-up passed on August 27, 2026.
- Scheduler: production API is enabled. Job `community-hub-registration-jobs-production` is configured in `us-central1`, paused, scheduled every 15 minutes in `America/Chicago`, and uses 3 retries. Unauthorized access returned 401 and two authorized empty runs returned 200 without duplication. Enable only after steps 19–25 pass.
- Accessibility/risk: the launch owner reported the Narrator matrix passed and accepted the 9 moderate dependency advisories with controls through August 14, 2026; 0 high/critical advisories remain.

Cloud Scheduler pricing at this checkpoint is 3 jobs free per billing account per month and USD 0.10 per additional job per month; paused jobs count. Executions are not separately billed by Scheduler, but downstream service usage is. Confirm current pricing at [Google Cloud Scheduler pricing](https://cloud.google.com/scheduler/pricing) before material schedule expansion.

## Premium release deployment payload — July 14-15, 2026

The premium release changes application code and hosted assets only. It does not change `firestore.rules`, `storage.rules`, `firestore.indexes.json`, the production App Hosting environment contract, Scheduler job definition, SMTP credentials, TTL policies, or production data migrations.

Deployment-window order for this release:

1. Reconfirm production project `findyourchurch-24562`, project number `443706380375`, database `findyourchurchpal`, bucket `findyourchurch-24562.firebasestorage.app`, backend `findyourchurch-palacios`, and canonical host.
2. Reconfirm the protected export/import recovery artifact, PITR/delete protection, two schedules, Storage soft delete, 27 ready indexes, monitoring channels/policies, App Check enforcement, Secret Manager references, and paused Scheduler.
3. Deploy/read back the committed Firestore and Storage rules if operator permissions allow; stop if rules cannot be verified or if public/private probes fail.
4. Deploy the premium application from the approved commit range to backend `findyourchurch-palacios` only.
5. Verify canonical and `www` redirects, homepage, directory, church profiles, events, policies, login routes, robots, sitemap, and structured metadata.
6. Run controlled representative and platform-administrator smoke with synthetic records only; remove/restore every fixture.
7. Send one controlled production email to the approved test recipient and verify receipt, support Reply-To, unmonitored notice, production links, SPF/DKIM/DMARC, and branding. Do not contact churches or production lists.
8. Verify one branded PDF and XLSX export privately, then validate expiration/cleanup.
9. Invoke the paused Scheduler endpoint once with valid authentication, repeat for idempotency, and inspect safe operational logs.
10. Verify App Check valid traffic and monitoring. Only then enable the production Scheduler and begin the staffed observation window.

The branded communications must state that the service is provided free of charge by El Roi Digital Ministries and direct optional support to `https://elroidigital.org/donate.html`. Every noreply message must state that the mailbox is unmonitored and direct replies or questions to `support@findyourchurchpalacios.org`.

## Executed Premium Production Release — July 15, 2026

Release state: **GO / live with active observation**.

- Source branch: `codex/community-hub-premium-production-launch`; deployed source commit: `f023f62f6011879b0ea6984efc20e21107f364a0`; App Hosting revision: `findyourchurch-palacios-build-2026-07-15-001`.
- Target: project `findyourchurch-24562`, database `findyourchurchpal`, bucket `findyourchurch-24562.firebasestorage.app`, backend `findyourchurch-palacios`, canonical `https://findyourchurchpalacios.org`.
- Production Firestore/Storage rules and indexes deployed successfully. Firebase index reconciliation initially deleted four untracked TTL field overrides; this triggered the rollback gate. All four were restored to `ACTIVE` immediately and the exact overrides are now versioned in `firestore.indexes.json` to prevent recurrence.
- Public smoke: homepage, churches, events, about, contact, privacy, terms, portal/admin login, robots, and sitemap returned HTTP 200. `www` redirected `/events` to the same canonical path with HTTPS 308. The sitemap excluded portal, admin, registration, management, and tokenized routes.
- Authenticated smoke: controlled representative and administrator navigation passed. The representative created a draft, verified public privacy, uploaded a flyer, published, activated RSVP, submitted one registration, saw dashboard/detail, toggled/restored check-in, and downloaded private PDF (2,408 bytes) and XLSX (9,256 bytes). The controlled event and all fixtures were removed; no live test object remains.
- Email: all 15 branded templates were accepted and received by the approved mailbox; Gmail authentication reported SPF/DKIM/DMARC pass. Reply-To, Return-Path, support direction, exact unmonitored notice, production links, no staging links, free-service language, donation link, and PDF/XLSX branding passed. The controlled registration produced and delivered the expected confirmation and administrator notification.
- App Check: valid browser traffic and representative sign-in passed while unattested/headless Authentication was rejected.
- Scheduler: unauthorized/invalid requests returned 401, wrong environment returned 400, two authorized repeats returned 200 without duplicate or failed work, and Cloud Logging captured both. The production job is enabled; the first automatic run completed successfully at 2026-07-15T01:00:56Z.
- Monitoring: 13 policies and 3 email channels are enabled. The old homepage content matcher was stale after the premium copy launch; the uptime check now measures canonical HTTPS 200 and fresh Google checker points pass. The new revision had zero error-level Cloud Run entries in the verification window.
- Recovery: PITR/delete protection, daily/weekly schedules, protected export/import recovery, and seven-day Storage soft delete are active. Scheduled backup `8c28bd31-3936-406e-b92e-7ed2bc0cfdc0` was restored and verified in isolated database `recovery-managed-20260827-1722` on August 27, 2026; the recovery database was removed after an exact second identifier check.
- Release hygiene: temporary Auth, Firestore, and live Storage fixtures were deleted and verified absent. `main` was not modified and this branch was not pushed.

Rollback remains mandatory on isolation/privacy failure, counter inconsistency or oversubscription, missing required email, duplicate jobs, valid-client App Check rejection, sustained 5xx/unavailability, broken existing church workflows, or unavailable monitoring.

## Production Acceptance Follow-up — July 15, 2026

- App Hosting `build-2026-07-15-008` is `READY`, its rollout is `SUCCEEDED`, and it serves application commit `bdf4849b9afff92bf89605f7d84944db8cda52c7` on the verified `findyourchurch-palacios` backend in project `findyourchurch-24562`.
- Guarded sessions `20260715120811` and `20260715121238` each passed 8 of 8 real production workflow stages. Both exact cleanup verifications passed and both temporary App Check tokens were revoked.
- Current branch head `3c54cb718b3887d5430ca4def5c8d7b53fb9933f` is pushed and contains only the final test-locator correction after the deployed application commit. `main` was not modified.
- SMTP acceptance and owner-confirmed delivery to the four role-alias inboxes pass. The optional two-hop forwarding chain through `michaelgatica@elroidigital.org` to Gmail does not yet deliver a unique marker; correct and retest those external forwarders separately from the application release.
- No production acceptance church, user, representative, event, registration, token, export, scheduled job, flyer, or private export remains.

Forwarding recheck session `20260715130231` passed the application workflow 8 of 8 and exact cleanup. Direct delivery to `michaelgatica@elroidigital.org` reached Gmail, as did the session's administrator notifications through `support@elroidigital.org`. Four uniquely marked messages accepted for the role aliases did not reach Gmail. Do not attribute this to the application or the El Roi-to-Gmail hop; verify each role alias's Jellyfish/Namecheap forwarder target and activation.

## August 7, 2026 recertification follow-up

The report-email acceptance gap is closed at the application level. Guarded session `20260807115427` passed all 8 serial stages against `https://findyourchurchpalacios.org`, including report-email success, and `cleanup:production-acceptance:guarded 20260807115427` verified exact fixture removal. The previous timeout remains historical evidence only.

The Search Console email received by `michaelgatica@gmail.com` identified missing `performer` and `offers` fields in Event structured data. Commit `83bc820` corrected the JSON-LD; local and staging live assertions pass, and production revision `findyourchurch-palacios-build-2026-08-07-004` is healthy. Google validation is still pending a Search Console recrawl and must be requested by an account with property access.

GitHub notifications for old failed `Validate build` and `deploy.yml` runs refer to historical/deleted runs. The current repository evidence is healthy: `Validate build` run `31067259443` and `Annual Listing Verification` run `31118597052` both completed successfully on `main`. No production deployment is triggered by either workflow in this follow-up.

## AI listing-review production release — August 8, 2026

- Release branch `codex/ai-listing-review` was pushed through commit `db64d5c321f7de26a6c391b1c9b7745b539349aa`; `main` was not merged or modified.
- Production identifiers were reverified as project `findyourchurch-24562`, project number `443706380375`, database `findyourchurchpal`, bucket `findyourchurch-24562.firebasestorage.app`, backend `findyourchurch-palacios`, and canonical host `https://findyourchurchpalacios.org` before every production write.
- Firestore PITR/delete protection, ready managed backups, daily/weekly schedules, seven-day Storage soft delete, and the prior application revision were confirmed before rollout. Firestore rules were deployed without index reconciliation.
- Production App Hosting rollout `build-2026-08-08-001` succeeded and serves the reviewed commit at 100 percent traffic. The production-only OpenAI credential remains a versioned Secret Manager binding; no key value is present in source, documentation, test output, or App Hosting plaintext configuration.
- AI listing review runs in `auto_clear`: a controlled safe update was moderated clear and auto-approved, while a controlled unsafe update was classified `needs_human`, remained pending, and did not alter the public listing.
- The release also moves to supported Next.js 16.3, Firebase 12.17.1, and bounded Sharp image metadata validation. The production audit is 7 moderate, 0 high, and 0 critical; the remaining nodes are within the launch owner's time-bounded ExcelJS/Firebase Admin/Google Cloud acceptance.
- Guarded production acceptance session `20260808143854` passed 9 of 9 stages: public baseline, church submission/admin publication, claim approval, AI safe/unsafe review, second representative, Central-time event create/edit, flyer, registration/waitlist/check-in, PDF/XLSX, report-email send path, administrator operations, accessibility, and supported cleanup controls.
- Exact fixture cleanup passed after the run, and its temporary App Check debug token was revoked. Canonical homepage, directory, events, portal/admin login, robots, and sitemap returned HTTP 200 with no browser console errors.

Release state: **GO / live with active observation**. Roll back to `findyourchurch-palacios-build-2026-08-07-004` for security isolation failure, incorrect automatic approval of unsafe content, valid-client App Check rejection, sustained 5xx/unavailability, registration counter drift, or broken existing church workflows.
