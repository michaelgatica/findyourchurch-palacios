# Launch Checklist

## Public visitor checks

- Homepage loads.
- Directory loads.
- Search works.
- Filters work.
- Clear filters works.
- Result count updates.
- Church profile loads.
- Call, email, website, and directions buttons work.
- Submit church flow works.
- Claim church flow works.
- About page loads.
- Contact page loads.
- Privacy page loads.
- Terms page loads.
- Listing guidelines page loads.
- Donation buttons and embed appear only when donations are enabled.

## Admin checks

- Admin login works.
- Non-admin cannot access `/admin`.
- Approve submission works.
- Deny submission works.
- Request changes works.
- Approve claim works.
- Approve update works.
- Audit logs are created.
- Email logs are created.
- Pending queues show accurate counts.

## Representative checks

- Portal login works.
- Non-representative cannot access `/portal`.
- Approved representative can access `/portal`.
- Representative can open `/portal/events`.
- Representative can create an event draft.
- Representative can upload a JPG, PNG, or WebP flyer.
- Representative can publish an event.
- Published event appears on `/events`, the church profile, and its event detail page.
- Representative can edit, duplicate, cancel, archive, restore, and delete draft events according to status rules.
- Representative can open `/portal/events/[eventId]/registration`.
- Representative can configure an internal registration form.
- Representative can submit a manual registration.
- Representative can view registration details and audit history.
- Representative can check in a registration.
- Representative can export a PDF roster.
- Representative can export an XLSX workbook.
- Representative cannot access another church's registration dashboard or exports.
- Edit church works.
- Auto-publish true works.
- Auto-publish false creates pending update request.
- Editor invite works.
- Second editor invite is blocked.
- Ownership transfer request works.
- Messages work.
- Suspended representative is blocked.

## Security checks

- Public users cannot view pending submissions.
- Public users cannot view internal notes.
- Representative cannot edit another church.
- Representative cannot read or edit another church's event in `/portal/events/[eventId]/edit`.
- Direct browser Firestore writes to event records remain blocked unless using trusted server actions.
- Direct browser Firestore writes to registration records, forms, counters, tokens, exports, jobs, and audit logs are blocked.
- Direct browser Storage uploads to event flyer paths remain blocked.
- Direct browser Storage reads of private registration exports are blocked.
- Only primary owner can invite editor.
- Only primary owner can request ownership transfer.
- Admin-only actions are still protected server-side.
- `.env.local` is not tracked by Git.
- No service account key or email provider secret is exposed client-side.

## Content and data checks

- Demo/sample churches are removed or clearly labeled.
- Workflow test data is removed if tests were run against live Firebase.
- Duplicate listings have been reviewed.
- Real church contact details have been verified.
- Last verified dates are reasonable.

## Deployment checks

- `NEXT_PUBLIC_SITE_URL` matches the live domain.
- `docs/community-ministry-hub-launch-readiness.md` has been reviewed.
- `docs/community-ministry-hub-staging-qa.md` has been completed against a nonproduction environment.
- `docs/community-ministry-hub-security-acceptance.md` has a launch-owner decision for residual risks.
- `APP_ENV` and `NEXT_PUBLIC_APP_ENV` are set correctly for the target environment.
- The admin nonproduction banner appears in staging and does not appear in production.
- Firebase Auth is enabled.
- Firestore named database is configured.
- Firestore indexes from `firestore.indexes.json` are deployed.
- Storage bucket exists and uploads work.
- Firestore rules reviewed.
- Storage rules reviewed.
- Event flyer upload is tested with a representative-owned church.
- Unsafe flyer uploads are rejected.
- External registration URLs require HTTPS.
- `REGISTRATION_TOKEN_SECRET` is configured in production.
- `REGISTRATION_JOBS_CRON_SECRET` is configured in production.
- Registration cron calls `POST /api/jobs/registration` with the `x-cron-secret` header.
- `/admin/ops` shows no critical production failures.
- `/admin/events` opens for the platform admin account.
- `/admin/event-reports` opens for the platform admin account.
- `/admin/event-categories` opens for the platform admin account.
- Registration confirmation, waitlist, reminder, digest, and final-report emails are tested with the real provider.
- Registration exports expire and are not readable through direct Storage URLs.
- Email provider configured and tested.
- Donation URL configured.
- Sitemap verified.
- Mobile layout checked on a phone-sized viewport.

## Hosted staging infrastructure checkpoint

Focused staging infrastructure evidence recorded July 13, 2026:

- Firebase project: `findyourchurch-staging-2026`.
- Firestore database: `findyourchurchpal`.
- Storage bucket: `findyourchurch-staging-2026.firebasestorage.app`.
- Firebase App Hosting backend: `community-hub-staging` in `us-central1` with the `staging` environment and `nodejs22` runtime.
- Staging URL: `https://community-hub-staging--findyourchurch-staging-2026.us-central1.hosted.app`.
- Latest focused local-source App Hosting rollout: succeeded July 13, 2026.
- Authenticated admin and representative portal areas visibly show the `STAGING` warning.
- The five fictitious QA accounts share an IAM-controlled password stored only as staging Secret Manager secret `FYC_STAGING_QA_PASSWORD`; App Hosting has no access to it.
- Staging Storage rules deployed; emulator rule tests and live staging trusted-upload/access tests passed.
- Church A representative created and published a fictitious event with a real staging Storage flyer; the flyer rendered publicly at 1200x675.
- Church A could not open Church B event administration or platform admin pages.
- Platform admin opened `/admin/events`, `/admin/event-reports`, `/admin/event-categories`, and `/admin/ops`.
- Public hosted smoke checks passed for homepage, directory, event visibility, direct unlisted behavior, cancellation, flyer, and missing-flyer content.
- Protected scheduler endpoint denied missing/invalid authentication, rejected the wrong environment, request bodies, and unexpected methods, and kept its secret out of client bundles and inspected logs.
- Cloud Scheduler API is enabled only in staging. Enabled job `community-hub-registration-jobs-staging` runs every 15 minutes in `America/Chicago` with three provider retries.
- Hosted scheduler certification completed digest, reminder, closing-report, export/token-cleanup, and retention-cleanup jobs; verified overlap lease, retry recovery, cross-church isolation, correlation logs, and zero duplicate email-log entries.
- `/admin/ops` was authenticated as the fictitious platform administrator and displayed the `STAGING` banner, scheduler events, 15 email templates, SMTP-blocked state, and disabled send controls.
- SMTP is blocked pending a staging-safe provider and credentials.
- Full accessibility, responsive, cross-browser, performance, dependency-upgrade, production, and release-certification work was not performed in this checkpoint.

This checkpoint remains blocked on live SMTP delivery. Scheduler infrastructure is ready; this is not approval for production deployment.

## Hosted accessibility and browser checkpoint

Focused staging evidence recorded July 14, 2026:

- Hosted URL and Firebase project remained `https://community-hub-staging--findyourchurch-staging-2026.us-central1.hosted.app` and `findyourchurch-staging-2026`.
- Chromium, installed Microsoft Edge, and Firefox completed public, representative, and platform-administrator workflow coverage.
- Standalone Chrome was not installed. Playwright WebKit passed in the final matrix; native Safari hardware was unavailable and is not inferred from WebKit.
- Seven viewport widths from 320px through 1920px passed public overflow checks in all three tested engines.
- Representative registration, form builder, check-in, export, and administrator surfaces passed 320px checks; registration passed 200 percent zoom/reflow.
- Sixty-six axe route/state scans completed with no critical or serious findings after corrections.
- Keyboard skip navigation, mobile navigation, account menu arrows/Escape/focus return, invalid-field focus, repeating attendee labels, form-builder controls, check-in actions, and admin tables passed.
- All identified high findings were fixed: unnamed admin controls, focus/landmark/live-region defects, ambiguous builder controls, Firefox 320px overflow, and Firefox multipart event-save navigation.
- Each tested engine created a fictitious draft, confirmed draft privacy, uploaded a staging flyer, published the event, verified the flyer publicly, toggled/restored check-in, and downloaded PDF and XLSX reports.
- Church A/B isolation and limited-manager/platform-admin boundaries passed in every tested engine.
- Remaining medium issues: event denials use church-oriented not-found wording, and Firefox/Next can log exact `Connection closed.` RSC errors or React 419 client-render recovery after successful representative navigation without workflow loss. The remaining accessibility environment gap is a native screen reader; native Safari hardware was not available.
- SMTP remains a separate full-certification blocker; no production deployment or production data change occurred.

Accessibility/browser recommendation: **ready for performance and SEO validation**. This is not production approval.

## Hosted performance and SEO checkpoint

Focused staging evidence recorded July 14, 2026:

- [x] Large staging seed was dry-run before confirmation and stayed pinned to `findyourchurch-staging-2026` / `findyourchurchpal`.
- [x] Dataset contains 131 events, 1,125 registrations, multiple churches/statuses/modes, and exactly 500 registrations on the export/pagination fixture.
- [x] Public response/render measurements passed for homepage, directory, event listing/filtering, event detail, church upcoming events, and flyers.
- [x] Registration dashboard uses 25-row cursor pages; admin events/reports use 50-row cursor pages; check-in, categories, operations, sitemap, and cleanup queries are bounded.
- [x] All 25 required staging composite indexes are ready; no new index was required.
- [x] Atomic capacity/idempotency/waitlist/cancellation/promotion/aggregate/rate-limit tests passed without oversubscription.
- [x] Six 500-registration PDF variants and one XLSX workbook passed time, size, pagination, long-text, totals, selected-field, participant, summary-sheet, and formula-safety checks.
- [x] Scheduler batch, retry, overlap, cleanup, retention, resume, idempotency, and operational-log checks passed.
- [x] Titles, descriptions, canonical URLs, Open Graph, structured data, robots, sitemap, unlisted privacy, and token non-disclosure passed on hosted staging.
- [x] Google Calendar and ICS start/end, timezone, venue, public URL, and cancellation behavior passed.
- [x] Supported operating limits are documented in `docs/community-ministry-hub-staging-qa.md`.
- [ ] Provider-backed staging SMTP delivery is still required.
- [x] Playwright WebKit equivalent passed; native Safari hardware was unavailable.
- [ ] Native screen-reader evidence remains an environment gap.

Performance/SEO itself passed. Production remains blocked by the final-certification gates documented below; do not deploy from this checkpoint.

## Cleanup safety

- Preview demo cleanup with `npm run cleanup:demo-data -- --dry-run`.
- Preview workflow cleanup with `npm run cleanup:test-data -- --dry-run`.
- Preview Community Hub staging reset with `npm run reset:community-hub-staging -- --dry-run` when using staging seed data.
- Only use `--confirm` after reviewing what will be removed.
- Do not run destructive cleanup against production unless you understand exactly what the script will delete.

## Final Launch Test Flow

### Public visitor

1. Visit homepage.
2. Browse directory.
3. Search and filter churches.
4. Open a church profile.
5. Use call, email, website, and directions buttons.
6. Submit a test church.
7. Confirm the pending submission message appears.

### Admin

1. Sign in as admin through the real UI.
2. View the pending submission.
3. Request changes on one test submission.
4. Deny a test submission.
5. Approve a test submission.
6. Confirm the approved church appears publicly.
7. Review email logs and audit logs.

### Claim and representative

1. Visit a public church profile.
2. Click `Claim This Church`.
3. Create or sign in as a user.
4. Submit the claim.
5. Approve the claim in admin.
6. Sign into the representative portal.
7. Edit the listing.
8. Test `autoPublishUpdates = true`.
9. Test `autoPublishUpdates = false`.
10. Approve the pending update in admin.
11. Send an admin message from the portal.
12. Invite an editor.
13. Submit an ownership transfer request.

### Community events

1. Sign in as a verified representative.
2. Open `/portal/events`.
3. Create a draft event.
4. Upload a valid flyer image.
5. Publish the event.
6. Confirm it appears on `/events`.
7. Open the event detail page.
8. Confirm the church profile shows the event.
9. Test an external HTTPS registration URL.
10. Confirm an HTTP registration URL is rejected.
11. Duplicate the event and confirm the copy is a draft.
12. Cancel the published event and confirm the public page shows the cancellation notice.
13. Archive the event.
14. Confirm a representative from another church cannot edit the event.

### Event registration

1. Create or edit an event with `Internal custom registration`.
2. Configure the registration form using a preset.
3. Add one custom optional field and one required field.
4. Publish the event.
5. Visit `/events/[eventSlug]/register`.
6. Submit a registration.
7. Confirm the confirmation page shows a nonsequential confirmation number.
8. Confirm the registrant receives the registration email.
9. Submit until capacity is reached and confirm waitlist behavior if enabled.
10. Open `/portal/events/[eventId]/registration`.
11. Search by name and confirmation number.
12. Open the registration detail page.
13. Check in the registrant.
14. Cancel a registration and confirm capacity/waitlist behavior.
15. Export a PDF roster.
16. Export an XLSX workbook.
17. Email a final report to an authorized recipient.
18. Confirm another church representative cannot view the registrations.

### Security

1. Confirm a non-admin cannot use `/admin`.
2. Confirm a non-representative cannot use `/portal`.
3. Confirm a representative cannot edit another church.
4. Confirm a suspended representative cannot edit.

## Launch Day Manual Test

### Public

1. Visit the homepage on the live domain.
2. Visit the church directory.
3. Search and filter churches.
4. Open a church profile.
5. Test the Call button.
6. Test the Email button.
7. Test the Website button.
8. Test the Directions button.
9. Test the Claim This Church button.
10. Test the Submit Your Church form.
11. Confirm the donation modal opens if enabled.
12. Confirm the donation embed or iframe fallback renders if enabled.
13. Confirm the mobile layout on a phone-sized viewport.

### Admin

1. Sign in with the real admin account.
2. View the dashboard.
3. View pending submissions.
4. Approve a test submission.
5. Deny a test submission.
6. Request changes on a test submission.
7. Approve a claim request.
8. Toggle `autoPublishUpdates`.
9. View email logs if available.
10. View audit logs if available.

### Representative

1. Create or sign in as a test representative.
2. Submit a claim request.
3. Have admin approve the claim.
4. Log into the representative portal.
5. Edit the listing with `autoPublishUpdates=true`.
6. Edit the listing with `autoPublishUpdates=false`.
7. Have admin approve the pending update.
8. Send a message to admin.
9. Invite one editor.
10. Verify the second editor invite is blocked.
11. Request ownership transfer.

### Security

1. Confirm a non-admin cannot access `/admin`.
2. Confirm a non-representative cannot access `/portal`.
3. Confirm a suspended representative cannot edit.
4. Confirm a representative cannot edit another church.
5. Confirm pending submissions do not appear publicly.
6. Confirm pending claims do not appear publicly.
7. Confirm draft events do not appear publicly.
8. Confirm private registration data does not appear on public event pages.
9. Confirm private registration exports cannot be opened directly from Storage.

## Automated Pre-Launch Checks

Run these locally before requesting deployment:

```powershell
$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
npm run test:event-validation
npm run test:directory-routing
npm run test:registration-validation
npm run test:registration-reports
npm run test:registration-scheduler
npm run test:platform-launch-readiness
npm run test:staging-validation
npm run test:event-security
npm run test:registration-emulator
npm run lint
npm run build
```

Only run live Firebase workflow tests when the environment is intentionally pointed at a non-production project or when production test data has been explicitly approved.

## Final Certification Gate — July 14, 2026

Current decision after the owner closure record below: **CONDITIONAL GO for a controlled production deployment window**. Do not merge, deploy further, enable automation, or open production registrations without the separate launch-window approvals and smoke checks.

Completed staging evidence:

- [x] Firestore and Storage rules passed emulator and live staging access tests.
- [x] Hosted public, representative, limited-manager, and platform-admin workflows passed.
- [x] Scheduler authentication, idempotency, retry, overlap, digest/reminder/report, cleanup, and retention passed.
- [x] Chromium, Firefox, Playwright WebKit, and an earlier installed-Edge pass cover available browser engines; 7 viewports and 200 percent reflow passed.
- [x] 63 final axe scans had no critical or serious finding; all discovered critical/high issues are resolved.
- [x] Large-data pagination, 500-record PDF/XLSX, performance, SEO, sitemap, structured data, Open Graph, unlisted privacy, and calendar links passed.
- [x] Existing homepage/directory/church/legacy/submit/contact/policy/representative/admin/mobile workflows passed on hosted staging.
- [x] Compatible prior-release rollback and latest-release restoration preserved staging data and verified Scheduler/email pause controls.
- [x] Firebase Admin 14 passed compatibility recertification; the production audit is now 9 moderate advisory nodes, 0 high, and 0 critical, with no unsafe force fix or override applied.

Blocking approvals/configuration:

- [x] Launch owner accepts the 9 moderate dependency advisory nodes with documented controls and the August 14, 2026 remediation target; 0 high and 0 critical advisories remain.
- [x] Approved SMTP provider delivered controlled registration, waitlist, reminder, administrator, PDF, XLSX, and scheduled-report messages; SPF/DKIM/DMARC, staging links, notice, Reply-To, attachments, and duplicate prevention were verified. Return-Path was observed; no destructive bounce test was authorized.
- [x] Launch owner reported the documented hosted-staging Windows Narrator/Chrome listening matrix as passed; no critical/high finding was reported.
- [x] Platform owner requires App Check enforcement at launch; staging monitor-mode token exchange returned HTTP 200 and production configuration rejects any mode other than `enforced`.
- [x] Operations configured three email channels and 13 Google Cloud alert policies; a controlled alert was received without sensitive content.
- [x] Audit, email, terminal-job, and operational-event TTL is active with 400/180/90/180-day periods and the superadmin operations portal shows safe summaries.
- [x] Production Firestore PITR, schedules, current export/import recovery, dedicated protected export bucket, and Storage soft-delete recovery are verified.
- [x] Launch owner explicitly waived SMTP credential rotation; do not reproduce the credential in source, docs, or reports.
- [x] Approved noreply credential is bound through production Secret Manager; all 15 templates were received and the reserved-domain failure probe returned sanitized SMTP 550.
- [x] Restore a scheduled managed-backup artifact in an isolated database; backup `8c28bd31-3936-406e-b92e-7ed2bc0cfdc0` passed collection, representative-document, 27-index, and exact-cleanup verification on August 27, 2026.
- [x] Production Firebase project/database/bucket, App Hosting backend, secrets, canonical DNS/TLS, SMTP DNS, Scheduler, indexes, and rules received deployment-window verification.

## Concise Post-Deployment Smoke Checklist

Use only controlled records and stop on any isolation, privacy, counter, or environment mismatch.

- [x] Homepage, directory count/filter, church page, and legacy redirect work on canonical HTTPS.
- [x] Production listing/publication/flyer/private-draft probes and identical-revision staged cancelled/fallback/unlisted probes pass.
- [x] Controlled representative signs in, creates one draft, uploads a flyer, publishes/cleans up, and remains outside platform-admin scope.
- [x] One controlled registration produces correct capacity/counter, confirmation page, management link, and received email.
- [x] Registration dashboard/detail/check-in and private PDF/XLSX work; expiration controls passed on the identical staged revision.
- [x] Platform admin opens events, moderation, categories, and operations; ordinary representative is denied.
- [x] Unauthorized Scheduler request is denied; authorized repeat and first automatic invocation produce no duplicate work.
- [x] Monitoring receives safe controlled signals without registration answers, children/medical data, addresses, tokens, or secrets.

Rollback immediately for cross-church/private-data exposure, oversubscription/counter drift, duplicate email/job delivery, configuration mismatch, sustained registration failure, broken existing church workflows, or an unmonitorable release. Follow `docs/community-ministry-hub-rollback.md`.

## Production Blocker Closure Gate — July 14, 2026

- [x] Universal noreply text/HTML notice and monitored support Reply-To validated across all 15 templates.
- [x] Seven provider-backed staging message types received; SPF, DKIM, DMARC, attachments, staging links, and duplicate protection validated.
- [x] App Check reCAPTCHA Enterprise monitor-mode token exchange passed; production mode is required to be `enforced`.
- [x] Three Google Cloud email channels, one uptime check, 12 log metrics, and 13 alert policies configured; controlled alert received.
- [x] Staging daily/weekly Firestore backup schedules created and Storage seven-day soft-delete recovery exercised.
- [x] Firestore TTL active for audit/email/terminal-job/operational records; safe superadmin summaries visible.
- [x] Current production export `prelaunch-20260714T203054Z` imported into an isolated recovery database; 42 churches and 1 location matched, and the recovery database was removed.
- [x] Scheduled managed-backup artifact restored and verified in isolation on August 27, 2026; the recovery database was removed after a second identifier/protection check.
- [x] Launch owner explicitly waived SMTP credential rotation; the exception is recorded.
- [x] Approved noreply credential is privately bound in production Secret Manager; SMTP 250 acceptance, Gmail receipt, SPF/DKIM/DMARC, TLS, Return-Path, support Reply-To, and the unmonitored notice pass.
- [x] Authorized reserved `.invalid` recipient probe was rejected at SMTP with sanitized 550; no third party was contacted.
- [x] Launch owner accepted all 9 remaining moderate dependency advisory nodes with controls and target date; 0 high/critical advisories remain.
- [x] Launch owner reported the hosted-staging Narrator listening matrix as passed; this is owner-supplied manual evidence.
- [x] Approved controls were reproduced and verified against production identifiers during the deployment window.

### Production infrastructure preflight — July 14, 2026

- [x] Production project/database/bucket/backend identifiers verified explicitly.
- [x] Firestore PITR and delete protection enabled.
- [x] Daily 14-day and Sunday weekly 84-day managed backup schedules created.
- [x] Production PITR clone completed, representative church/location records matched, and recovery database was removed.
- [x] A current production export was imported into an isolated recovery database, source counts and representative records matched, and the recovery database was removed.
- [x] Restore a scheduled managed-backup artifact and retain the evidence; completed August 27, 2026 using isolated database `recovery-managed-20260827-1722`.
- [x] Production Storage seven-day soft-delete recovery exercise passed.
- [x] Production monitoring resources created; one controlled alert opened/resolved and the corrected five-minute website-unavailable policy delivered a real critical outage alert to the launch-owner Gmail mailbox.
- [x] Production Cloud Logging retention verified: `_Default` 30 days, locked `_Required` 400 days.
- [x] Production Firestore TTL policies for audit, email, terminal-job, and operational-event records are `ACTIVE`; no historical backfill was needed because all four collections were empty.
- [x] Production App Check provider registered, enabled revision rolled out, token exchange returned HTTP 200, and Firestore/Storage/Authentication are `ENFORCED`; unattested Authentication is rejected while attested traffic passes.
- [x] Apex canonical DNS/TLS/App Hosting mapping verified.
- [x] Replace the `www` CNAME with the required App Hosting A/TXT records; Google and Cloudflare public resolvers return the intended values.
- [x] App Hosting reports active host/ownership/certificate state; verify path-preserving HTTPS 308 redirects and TLS.
- [x] Namecheap Stellar Plus limit documented as 200 messages/hour/domain and 100 recipients/message.
- [x] Privately bind the approved noreply credential and verify production delivery, receipt, authentication headers, Return-Path, support Reply-To, and the unmonitored notice.
- [x] Authorized reserved-domain invalid-recipient probe returned sanitized SMTP 550 before delivery; no third party was contacted.
- [x] All six sensitive application values, including SMTP, use versioned Secret Manager resources; App Hosting access is granted and plaintext backend overrides are removed.
- [x] All 27 required composite indexes are `READY`; homepage, events, directory, and church-profile public routes render without the prior index failure, and post-fix uptime points pass.
- [x] Re-run controlled public, representative, and platform-admin smoke after indexes/App Check rollout; all checked routes passed and every synthetic record was removed/restored.

Current decision: **CONDITIONAL GO for the controlled production deployment window.** The unchecked items are deployment-window execution or explicitly identified follow-ups. Keep registrations closed and the production Scheduler paused until merge/release approval, production rules verification, and controlled public/representative/admin/email/Scheduler smoke tests pass.

### Owner blocker closure and production operations update — July 14, 2026

- [x] Full email provider session `20260714-154026` sent all 15 Community Hub templates exactly once to the approved Gmail mailbox; all 15 arrived. PDF and XLSX attachments downloaded and parsed, SPF/DKIM/DMARC passed, TLS 1.3 and support Reply-To were present, and every message carried the unmonitored-mailbox notice.
- [x] Cloud Scheduler API is enabled in production. Paused job `community-hub-registration-jobs-production` targets `POST /api/jobs/registration` every 15 minutes in `America/Chicago` with 3 retries. Unauthorized requests return 401; two authorized empty runs returned 200 with zero duplicate work. Keep the job paused until launch approval.
- [x] The current Firestore export is stored in protected bucket `gs://findyourchurch-24562-firestore-backups` with uniform bucket-level access, public-access prevention, and 7-day soft delete.
- [x] The launch owner approved the retention decisions, advisory acceptance, backup execution, and native screen-reader pass. SMTP credential rotation remains explicitly waived.
- [x] Final release approval was supplied; committed Firestore/Storage rules, controlled post-deployment checks, and Scheduler enablement passed against explicit production identifiers. `main` was not merged.

Focused closure recertification passed TypeScript, validation/report/Scheduler/platform/staging/email/performance suites, lint, the 40-page production build, Firestore/Storage/Auth rules emulation, registration emulation, live staging Storage, hosted staging smoke, hosted Scheduler authentication, and diff checks. Audit: 346 production dependencies; 9 moderate, 0 high, 0 critical. At that checkpoint the CLI identity received HTTP 403 from the production Rules API; the authorized premium release window later completed explicit production rules deployment and controlled access verification.

## Premium release window — July 14-15, 2026

- [x] Premium green/gold public, directory, events, portal, and admin experience deployed to isolated staging.
- [x] Branded email, PDF, and XLSX include the free-service statement, optional El Roi support message, canonical donation URL, support Reply-To, and unmonitored-mailbox notice.
- [x] Chromium, installed Edge, Firefox, and Playwright WebKit have passing evidence for every required hosted workflow.
- [x] 84 combined axe scans report no critical or serious violation; seven viewports, authenticated phone layouts, keyboard/focus, and 200 percent reflow pass.
- [x] Full local, build, emulator, live staging Storage, hosted smoke, admin-ops, Scheduler, SMTP, performance, SEO, and audit gates rechecked.
- [x] Production identifiers, PITR/delete protection, 27 ready indexes, two schedules, Storage soft delete, canonical HTTPS, `www` redirect, and paused Scheduler rechecked read-only.
- [x] Deploy/read back committed production Firestore and Storage rules with explicit identifiers and rerun privacy/isolation probes.
- [x] Deploy the approved premium application revision to the explicit production backend.
- [x] Complete controlled production public, representative, administrator, email, export, App Check, Scheduler, and monitoring smoke tests.
- [x] Enable the production Scheduler only after all preceding smoke checks pass.
- [x] Begin the staffed launch observation window and retain rollback readiness.

Current gate: **GO / live with active observation.** The scheduled managed-backup restore follow-up passed on August 27, 2026.

## August 8 AI Review Release

- [x] Production backup, PITR, delete protection, Storage soft delete, project/database/bucket/backend, and rollback revision reverified.
- [x] Firestore rules deployed explicitly to `findyourchurch-24562`; indexes were not reconciled or changed.
- [x] App Hosting revision `findyourchurch-palacios-build-2026-08-08-001` serves commit `db64d5c321f7de26a6c391b1c9b7745b539349aa` at 100 percent traffic.
- [x] Safe controlled listing text auto-cleared and published; unsafe controlled text remained pending for human review and did not reach the public listing.
- [x] Guarded production acceptance session `20260808143854` passed 9 of 9 stages and exact cleanup; the temporary App Check token was revoked.
- [x] Next.js 16.3/Firebase 12.17.1/bounded Sharp validation build and deterministic suites passed; audit is 7 moderate, 0 high, 0 critical under the existing owner acceptance.
- [x] Canonical public, portal-login, admin-login, robots, and sitemap routes return HTTP 200 with no observed browser console errors.
- [x] Branch pushed; `main` was not merged or modified.

Current gate: **GO / live with active observation.**

## Premium Production Launch Record — July 15, 2026

- [x] Explicit production identifiers confirmed before rules, application, Scheduler, monitoring, and cleanup writes.
- [x] Firestore/Storage rules and 27 composite indexes deployed; all indexes are `READY`.
- [x] Four TTL policies restored to `ACTIVE` after the first index reconciliation exposed their missing repository overrides; the overrides are now committed.
- [x] Premium App Hosting revision `findyourchurch-palacios-build-2026-07-15-001` serves the canonical domain.
- [x] Canonical public/policy/login routes, robots, sitemap, and path-preserving `www` HTTPS 308 passed; no staging identity appeared.
- [x] Controlled representative/admin role smoke passed; ordinary representative remained denied from admin.
- [x] Controlled draft privacy, flyer upload, publication, RSVP activation, registration/capacity, dashboard/detail, check-in, PDF, and XLSX passed.
- [x] All disposable Auth, Firestore, and live Storage fixtures were deleted and verified absent.
- [x] All 15 branded production templates were accepted and received; SPF/DKIM/DMARC, support Reply-To, Return-Path, unmonitored notice, production links, no staging links, and branded PDF/XLSX passed.
- [x] Live controlled registration confirmation and administrator notification were received at the approved mailbox.
- [x] App Check valid browser traffic passed; unattested/headless Authentication was rejected.
- [x] Scheduler missing/invalid authentication, environment guard, two authorized repeats, safe logs, enablement, and first automatic run passed.
- [x] Thirteen alert policies, three channels, Cloud Logging/Error Reporting, and fresh status-based uptime points passed after removing a stale pre-redesign content matcher.
- [x] PITR/delete protection, daily/weekly schedules, protected export/import recovery, and Storage seven-day soft delete remain active.
- [x] Restore a scheduled managed-backup artifact in an isolated database and retain the evidence; completed August 27, 2026 with matching durable counts, representative records, and 27 ready indexes.
- [x] `main` was not modified and the premium production branch was not pushed by this task.
