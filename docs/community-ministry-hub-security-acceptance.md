# Community Ministry Hub Security And Risk Acceptance

Certification date: July 14, 2026

This record separates verified controls from risks that still require an owner decision. It is not production approval. After the initial read-only certification, the owner authorized a production infrastructure preflight and a guarded remediation rollout. That work configured monitoring, recovery controls, TTL, required indexes, Secret Manager bindings, SMTP, and App Check; deployed App Hosting revision `findyourchurch-palacios-build-2026-07-14-001`; and used temporary synthetic Auth/Firestore records for controlled access checks. Every synthetic identity, profile, representative record, audit record, and temporary church activity value was removed or restored after the checks. No merge to `main` occurred.

## Current Decision

**CONDITIONAL GO for a controlled production deployment window; production registrations remain closed until that window passes.** The launch owner reported the native Narrator matrix as passed, accepted the 9 moderate dependency advisory nodes with the documented controls and August 14, 2026 remediation target, authorized a safe production backup, and authorized full provider email testing. Production SMTP delivery and failure handling, monitoring, operational-record retention, App Check enforcement, Secret Manager binding, required indexes, canonical redirects, public routes, controlled representative/admin access, current Firestore export/restore, and Storage recovery are now verified.

This decision is not merge or deployment authorization. The launch window must still approve and merge the reviewed release, deploy and verify production rules from that release, run controlled public/representative/admin/email/Scheduler smoke tests, and enable the paused Scheduler job only after those checks pass.

## Managed Backup Restore Certification — August 27, 2026

- Gmail alert thread `1a0286a3560f74b7` reported the production backup-storage metric absent beginning August 22; resolved message `1a03d1075cd36d91` closed after four days. An explicit production query then found 20 `READY` backups.
- Backup `8c28bd31-3936-406e-b92e-7ed2bc0cfdc0` (snapshot `2026-08-27T17:22:43.448983Z`) restored successfully to isolated database `recovery-managed-20260827-1722` from `20:30:54Z` to `20:42:44Z`.
- Source and recovery contained the same 15 top-level collection identities. Durable collection counts matched; the only delta was 26 `operationalEvents` written after the snapshot. Representative church/location documents matched identity and field counts (58 and 10), and all 27 recovery composite indexes were `READY`.
- The recovery database inherited delete protection. After a second exact name, UID, backup-source, completion-state, and source-protection check, delete protection was disabled only on the recovery database and it was removed at `2026-08-27T20:45:16.529163Z`.
- Final inventory contains only source database `findyourchurchpal`, still protected by delete protection and PITR. The backup and both schedules remain intact.

Result: **PASS**. The managed-backup recovery follow-up is closed. The unrelated ambient GCloud project is `roi-personal-assistant`, so future production backup commands must continue to include `--project=findyourchurch-24562` explicitly.

## Production Infrastructure Preflight — July 14, 2026

Every production write explicitly targeted project `findyourchurch-24562`. The verified database is `findyourchurchpal` in `nam5`, the bucket is `findyourchurch-24562.firebasestorage.app`, and the App Hosting backend is `findyourchurch-palacios`. The Firebase CLI remained selected to staging; no command relied on its ambient selection.

| Area | Verified production evidence | Result / remaining gate |
| --- | --- | --- |
| Firestore recovery | Point-in-time recovery and database delete protection are enabled. Daily backups retain 14 days and Sunday weekly backups retain 84 days. A PITR clone and protected export/import passed in July. The first managed-backup restore later passed on August 27, 2026; see the current certification below. | Pass. Export/import, PITR clone, managed-backup restore, index recovery, cleanup, and retained source protection have all been verified. |
| Storage recovery | Seven-day soft delete was already active. A uniquely named fictitious object was uploaded, deleted, found as soft-deleted, restored, checksum/size matched, and deleted again. | Pass. Object versioning remains off; temporary private exports continue to rely on soft delete plus application expiry. |
| App Check | Production reCAPTCHA Enterprise provider is registered for the canonical/App Hosting domains. The served revision exchanged a reCAPTCHA Enterprise token for an App Check token with HTTP 200. Firestore, Storage, and Authentication were then atomically changed to `ENFORCED`. | Pass. An unattested Authentication probe is rejected with HTTP 401 and an attested browser request passes App Check and reaches normal Authentication validation. |
| Monitoring | Error Reporting API enabled; three email channels, one content-matched HTTPS uptime check, 12 sanitized log metrics, and 13 threshold policies are enabled. A controlled configuration-failure incident opened, emailed `michaelgatica@gmail.com`, and resolved. The uptime policy's stale check ID was corrected to the verified production check; the continuously failing homepage then opened a real critical incident after five minutes and delivered the critical outage email to the same mailbox. | Pass for the verified recipient and critical website-unavailable path. Support and escalation mailbox receipt still needs confirmation by their owners. |
| Cloud Logging retention | Production `_Default` retains 30 days and locked `_Required` retains 400 days. Firestore TTL policies for `auditLogs`, `emailLogs`, `eventScheduledJobs`, and `operationalEvents` are `ACTIVE`; all four production collections were empty when checked, so no historical backfill was required. | Infrastructure and application TTL configuration verified. |
| Canonical host | Apex DNS and App Hosting ownership/host/certificate are active. TLS hostname verification passed. The required `www` A and ownership TXT records resolve through public DNS. App Hosting reports `HOST_ACTIVE`, `OWNERSHIP_ACTIVE`, and `CERT_ACTIVE`, with reconciliation complete. | Pass. HTTPS requests to `/`, `/churches`, and `/community-events` return path-preserving 308 redirects to the canonical non-`www` host. |
| SMTP provider | Namecheap Stellar Plus authenticated through the canonical TLS endpoint using the Secret Manager binding. Session `20260714-154026` sent all 15 Community Hub templates exactly once to the approved Gmail mailbox; all 15 were received. PDF/XLSX attachments were retrieved and parsed. Received headers show SPF, DKIM, and DMARC pass, TLS 1.3, the noreply Return-Path, and support Reply-To; every message carries the required unmonitored-mailbox notice. | Pass. The controlled reserved-domain invalid-recipient probe was rejected at SMTP with sanitized `550`, proving failure handling without contacting a third party. Stellar Plus limits remain 200 messages/hour/domain and 100 recipients/message. |
| Controlled public and role smoke | The new revision served `/`, `/events`, a real church profile, `/portal/login`, and `/admin/login` without a Server Components/index error. A temporary synthetic administrator reached `/admin`, events, reports, categories, and operations. A temporary church editor reached portal, events, event-create, church-edit, and team pages and was denied `/admin/events`. | Pass for public, representative, and platform-admin routing/authorization. The only production event belongs to the assigned smoke church, so a distinct live cross-church event URL was unavailable; staging isolation and emulator evidence remain authoritative for that case. |
| Secret storage | Six production secrets now hold the Firebase client key, SMTP password, registration token, export signing key, Scheduler token, and listing-verification token. App Hosting access was granted and plaintext backend overrides were removed. `apphosting.yaml` references Secret Manager for every sensitive value. | Pass. The production `/admin/ops` page reported 26 passed, 2 warnings, and 0 failed configuration checks without displaying secret values. |

The owner explicitly waived SMTP credential rotation. That waiver removes only the rotation action; it does not accept plaintext backend secret storage, an invalid Secret Manager version, sender mismatch, or missing bounce evidence.

## Production Blocker Closure Evidence

Owner decisions are recorded without inference:

| Decision | State | Evidence / remaining condition |
| --- | --- | --- |
| Sender and support routing | Approved | Staging uses `noreply@findyourchurchpalacios.org`; `Reply-To` and the required text/HTML notice direct replies and questions to `support@findyourchurchpalacios.org`. The application rejects a noreply configuration with any other reply-to address. |
| App Check | Approved and enforced | Production token exchange returned HTTP 200, Firestore/Storage/Authentication are `ENFORCED`, an unattested Authentication request is rejected, and an attested browser request succeeds through the App Check gate. |
| Monitoring stack and recipients | Approved | Google Cloud Monitoring, Error Reporting, and Cloud Logging selected. Three email channels and 13 enabled policies implement the owner's thresholds. A controlled alert was received through the approved channel. |
| Firestore backup / Storage recovery approach | Approved and verified | Daily 14-day plus Sunday weekly 12-week Firestore schedules are configured. The dedicated export bucket enforces uniform access, public-access prevention, and seven-day soft delete. Both the protected export/import and the August 27 managed-backup restore passed in isolated databases with matching inventory/representative evidence and exact cleanup. |
| Operational retention categories | Approved | TTL is active for audit, email, terminal Scheduler-job, and operational-event records. Current periods are 400, 180, 90, and 180 days respectively. Existing staging records were backfilled without registration answers or credentials. |
| Dependency risk | Approved with controls | The launch owner explicitly accepted all 9 moderate nodes through the August 14, 2026 target. There are 0 high and 0 critical advisories; no force fix or unsupported override was applied. |
| Native screen reader | Owner reported pass | The launch owner explicitly reported the documented hosted-staging Windows Narrator/Chrome listening matrix as passed. No critical or high native-reader finding was reported. This is owner-supplied manual evidence. |

SMTP provider evidence: Namecheap Shared Hosting Mail was exercised through its canonical TLS endpoint. Seven controlled staging message types passed earlier. Production certification session `20260714-154026` then sent all 15 Community Hub templates to the approved Gmail address: registration and RSVP confirmations, waitlist confirmation/promotion, update/cancellation, event cancellation/reminder, organizer/capacity/closed notices, PDF, XLSX, combined report, and scheduled digest. Gmail received all 15; the retrieved PDF opened as one page and the XLSX opened with two sheets and correct fictitious totals. SPF, DKIM, and DMARC passed; DMARC remains monitoring policy `p=none`. Headers show TLS 1.3, the noreply Return-Path, support Reply-To, and the universal unmonitored-mailbox notice. A reserved `.invalid` recipient was rejected synchronously with sanitized SMTP `550`; no third party was contacted.

The launch owner directed that SMTP credential rotation be omitted. That exception is recorded as an owner decision and is not silently treated as a security recommendation. The credential must still be supplied through a private secret channel and bound through Secret Manager; it is not placed in source, documentation, commits, screenshots, or the final report.

Staging Cloud Logging uses the project `_Default` bucket with 30-day retention. Event-report moderation and export actions are covered by the 400-day application audit category; safe authorization/rate-limit events are covered by the 180-day operational category. Registration answers, tokens, credentials, medical/minor details, and complete addresses are excluded from both structured alerts and retained operational summaries.

## Production Dependency Audit

Command run on July 14, 2026:

```text
npm audit --omit=dev --json
```

Result after safe remediation: 346 production dependencies; 9 moderate advisory nodes; 0 high; 0 critical. The 9 nodes reduce to two upstream vulnerabilities: PostCSS CSS-stringification XSS and UUID buffer-bound handling in UUID v3/v5/v6 when a caller supplies a buffer. Firebase Admin was upgraded from `13.10.0` to `14.1.0`, its documented Node 22 and modular-import requirements were satisfied, and the full local suite passed. That removed the Firestore and `google-gax` advisory nodes. Remaining parent packages are at the newest supported lines; npm's suggestions are incompatible downgrades, upstream major changes, or unsupported overrides. `npm audit fix --force` was not run.

The launch owner explicitly accepted every remaining moderate advisory on July 14, 2026 with the documented compensating controls. The platform technical owner remains responsible for review and safe remediation by August 14, 2026. Acceptance does not authorize unsupported overrides or `npm audit fix --force`.

| Package | Direct or transitive | Dependency path | Severity | Vulnerability and affected code path | Public exposure | Available fix and breaking impact | Compensating controls | Launch decision | Owner / target |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `next@15.5.20` | Direct | application -> `next` -> `postcss` | Moderate | Inherits PostCSS unescaped `</style>` CSS-stringification XSS. Next renders the public application and processes application-owned CSS. | Public Next runtime; no user-authored CSS or CSS template surface exists. | npm proposes an unsafe `next@9.3.3` downgrade; Next 16 is a major framework migration. No compatible Next 15 fix is published. | Static application CSS, no user CSS authoring, input validation, staging CSP review queued. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `postcss@8.4.31` | Transitive | application -> `next@15.5.20` -> `postcss@8.4.31` | Moderate | GHSA-qx2v-qp2m-jg93: XSS through unescaped `</style>` in CSS stringify output. | Processing is internal to Next; registrants and representatives cannot submit CSS. | Fixed in PostCSS 8.5.10, but Next 15 pins 8.4.31 exactly. An override is not a supported Next configuration and was not applied. | Same as the Next row; do not add user-controlled CSS generation. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `firebase-admin@14.1.0` | Direct | application -> `firebase-admin` -> Cloud Storage transport | Moderate | Inherits the remaining UUID/request advisory through its optional Storage dependency. Firebase Admin is used for Firestore, Auth, and Storage server operations. | Server-only; no Admin credentials or APIs are shipped to the browser. | Version 14.1.0 is current and passed compatibility recertification. npm now suggests an incompatible downgrade to `10.3.0`, which was rejected. | Node 22 runtime, modular imports, managed App Hosting service account, staging/project guards, rules tests, church-scoped service authorization. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `@google-cloud/storage@7.21.0` | Transitive/optional | application -> `firebase-admin@14.1.0` -> `@google-cloud/storage` -> `gaxios` / `retry-request` / `teeny-request` | Moderate | Inherits UUID-related request-transport advisories. Used for trusted flyer and private export Storage operations. | Server-only trusted upload/export path. | 7.21.0 is the latest compatible release. npm's suggested Firebase Admin downgrade is incompatible and does not provide a supported current stack. | Browser writes denied, upload type/size/dimension checks, church ownership enforcement, private export paths. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `gaxios@6.7.1` | Transitive | application -> Firebase Admin -> Cloud Storage transport -> `gaxios` -> `uuid@9.0.1` | Moderate | Inherits UUID advisory. Used for server-side Google HTTP transport. | Server-only. | A direct major override would violate the parent package range and was not applied; the Firestore branch now uses fixed `gaxios@7`. | No application call supplies UUID output buffers; service account remains server-side. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `retry-request@7.0.2` | Transitive | application -> Firebase Admin -> Cloud Storage -> `retry-request` -> `teeny-request` | Moderate | Inherits the UUID advisory through the legacy Storage request transport. | Server-only. | Version 8 is an upstream major dependency change; the Firestore branch now uses fixed `retry-request@8`. | Trusted server paths, bounded retries controlled by upstream library, no public transport API. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `teeny-request@9.0.0` | Transitive | application -> Firebase Admin -> Cloud Storage / `retry-request` -> `teeny-request` -> `uuid@9.0.1` | Moderate | Inherits UUID advisory. Used by the server-side Storage request stack. | Server-only. | Version 10 is an upstream major dependency change; the Firestore branch now uses fixed `teeny-request@10`. | Same server-only controls; no caller-supplied UUID buffer. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `exceljs@4.4.0` | Direct | application -> `exceljs` -> `uuid@8.3.2` | Moderate | Inherits UUID buffer-bound advisory. ExcelJS is used for authorized XLSX exports. | Authenticated church-scoped export route; not a public UUID API. | npm proposes the older `exceljs@3.4.0`; no fixed newer ExcelJS release is available. The downgrade is unsupported for this application. | Church-scoped authorization, private Storage, 24-hour expiry, 1,000-registration cap, 10 MB cap, formula-injection escaping. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |
| `uuid@8.3.2` and two `uuid@9.0.1` copies | Transitive | ExcelJS; Storage `gaxios`; Storage `teeny-request` | Moderate | GHSA-w5hq-g745-h8pq: missing buffer bounds check in UUID v3/v5/v6 when `buf` is supplied. | No application route accepts or forwards a UUID output buffer. Application-owned identifiers use Node `crypto.randomUUID`; transitive callers use their internal ID paths. | Fixed at UUID 11.1.1, outside the parent packages' declared major ranges. Direct overrides were not applied. | Do not expose transitive UUID APIs; keep export and Admin SDK paths authenticated and server-only. | Accepted with controls; nonblocking through target date. | Platform technical owner + launch owner / 2026-08-14 |

## Security Control Acceptance Matrix

| Control | Evidence actually run or inspected | Result | Residual risk / launch impact |
| --- | --- | --- | --- |
| Public registration reads | Firestore rules deny browser access to `eventRegistrations`; emulator rules and registration-emulator suites exercise anonymous access. | Pass | Production rules must be deployed only after backup and index readiness. |
| Public registration list | Rules allow registration records only to admins and deny untrusted writes; public route reads a sanitized confirmation lookup only. | Pass | Re-run deployed rules tests after production rules deployment. |
| Cross-church registration access | Service authorization requires matching event/church representative access; emulator, hosted Church A/Church B, and live staging tests passed. A temporary production church editor authenticated successfully and was denied platform administration. | Pass | Production had no distinct other-church event/registration fixture, so live cross-church event access remains covered by staging/emulator evidence rather than an invented production record. |
| Cross-church event administration | Trusted server services enforce church/event ownership; Church A could not open Church B event administration; limited event manager could not access platform admin. The controlled production editor/admin fixtures were removed after route checks. | Pass | The only production event belonged to the assigned smoke church; no unrelated production event was modified or created merely to repeat this denial. |
| Cross-church Storage access | Browser writes are denied; trusted server upload checks church/event ownership. Storage emulator and live staging isolation tests passed. | Pass | Production bucket identity must be rechecked before rules deployment. |
| Private exports | `private/event-exports/{churchId}/{eventId}` denies all browser access; download route checks authenticated church scope and expiry. | Pass | Production signing secret must be unique and stored in Secret Manager. |
| Export expiry | Export records expire after 24 hours; expired download is denied and cleanup deletes bounded expired records. Report and hosted scheduler suites passed. | Pass | Configure the production cleanup schedule and alert on failures. |
| Management tokens | Raw tokens are returned only to intended flows; Firestore stores a secret hash as the document ID; expired/revoked tokens fail; normal tokens expire after 180 days. | Pass | Rotating `REGISTRATION_TOKEN_SECRET` revokes existing links; launch communications must account for that. |
| Unlisted enumeration | Public list queries require `published + public + wasPublished`; rules deny list queries for unlisted events while allowing a known direct document link. Rules, hosted smoke, and SEO/sitemap tests passed. | Pass | Re-run after production index/rules deploy. |
| Never-published cancelled drafts | Direct public access requires `wasPublished`; cancelled unpublished fixture is denied. Firestore rules test passed. | Pass | None beyond post-deploy rules verification. |
| Scheduler authentication | Endpoint requires `REGISTRATION_JOBS_CRON_SECRET` and environment guard; unauthorized hosted request denied and authorized scheduler certification passed. | Pass | Production scheduler secret and job must be created together; never reuse staging. |
| Email idempotency | Scheduled jobs use deterministic idempotency keys and `deliveryCompletedAt`; hosted duplicate execution produced zero duplicate email-log entries. | Pass for application behavior | Provider-backed delivery, bounce handling, and provider message IDs remain untested and block production. |
| Sensitive log exclusion | Email console output omits bodies and addresses except recipient domain; email error redaction removes credentials; registration answer values are omitted from audit notes; scheduler metadata is counts/status only. Source audit and staging email redaction test passed. | Pass with gaps | Authorization-denial and rate-limit telemetry is incomplete; log sink controls and retention remain production prerequisites. |
| App Check | reCAPTCHA Enterprise is active in staging monitor mode; hosted token exchange returned HTTP 200. | Pass in staging | Owner requires production enforcement at launch; valid-client smoke tests must pass immediately after enforcement. |
| Rate limiting and bot controls | Registration honeypot is active; per-event/request-identity limit is 8 submissions per 15 minutes; duplicate/idempotency records are transactionally enforced. Public event reports also use a honeypot and hashed request metadata. App Check is enforced for Authentication, Firestore, and Storage. | Pass | Application-layer limits and App Check are active; distributed high-volume abuse remains a monitored residual risk. |
| Environment separation | Staging guards check `APP_ENV`, client/admin project IDs, Storage bucket, database, allowed hostname, and `PRODUCTION_FIREBASE_PROJECT_ID`. Admin/portal visibly show `STAGING`. | Pass | Production deployment must positively confirm every identifier before each write. |

## Logging Privacy Review

The following must never be copied to `operationalEvents`, infrastructure logs, screenshots, or incident tickets: registration answers, passwords, private keys, API/SMTP/scheduler/token secrets, raw management/export tokens, child names, allergy/medical data, emergency contacts, full street addresses, or complete recipient lists.

Verified safe patterns:

- Console email logging records recipient domain, subject, attachment count, and `body=omitted`.
- Transactional email failure logging redacts SMTP username/password and provider API keys and omits the body.
- Registration update audit entries explicitly omit answers.
- Scheduler events record job ID/type, attempts, counts, retry state, and safe error messages—not registration payloads.
- Public event-report operations log event/report identifiers and reason only; reporter details remain in the private report record.

Known monitoring gaps:

- Authorization denials are enforced but do not consistently create an `operationalEvents` record.
- Registration rate-limit and capacity rejections fail safely but do not consistently emit dedicated operational event types.
- Successful event/registration/export activity is primarily in `auditLogs` and `emailLogs`, not one unified external monitoring stream.
- Infrastructure authorization-denial and registration-failure signals are not yet normalized into one application event taxonomy; the existing log metrics and alert policies still cover their approved thresholds.

These gaps do not weaken the authorization decision itself. Production monitoring, Cloud Logging retention, and Firestore TTL are configured; the remaining telemetry normalization work is a post-launch improvement unless the launch owner elevates it.

## Accepted, Deferred, And Pending Risks

| Risk | State | Compensating control | Risk owner | Target | Launch impact |
| --- | --- | --- | --- | --- | --- |
| 9 moderate production advisory nodes | Accepted with controls | Server-only exposure limits, no user CSS, no caller-supplied UUID buffers, authenticated private exports; Firebase Admin 14 compatibility recertified | Platform technical owner + launch owner | 2026-08-14 | Nonblocking through target date; reopen if severity/exposure changes |
| Provider-backed SMTP | Production delivery and failure path certified; owner waived credential rotation | Enabled Secret Manager binding, 15/15 Gmail receipts, SPF/DKIM/DMARC pass, TLS, support Reply-To/notice, Return-Path, parsed attachments, and sanitized SMTP 550 invalid-recipient handling | Ministry operations owner | Completed 2026-07-14 | Closed |
| App Check | Owner approved enforcement; completed | Production exchange HTTP 200; Authentication/Firestore/Storage `ENFORCED`; unattested request rejected; attested browser request passed | Platform technical owner | Completed July 14, 2026 | Closed; roll back only if verified legitimate clients are blocked |
| External alerts | Production configured and received | Three channels, 13 policies, controlled configuration alert delivery, and a real critical five-minute website-unavailable alert; safe structured log fields only | Operations owner | Completed 2026-07-14 | Closed for the verified launch-owner channel; support/escalation owners still confirm their mailbox receipt |
| Authorization/rate-limit operational telemetry incomplete | Deferred | Enforcement still fails closed; infrastructure logs available | Platform technical owner | Within 30 days of launch, with launch-owner acceptance | Conditional blocker |
| Native screen-reader evidence | Owner reported pass | Documented Windows Narrator/Chrome listening matrix plus axe and keyboard/semantic tests with zero critical/serious findings | Accessibility/launch owner | Completed 2026-07-14 | Closed; owner-supplied manual evidence |
| Native Safari hardware unavailable | Documented limitation | Chromium, Edge, Firefox, and Playwright WebKit hosted suites passed | QA/launch owner | Post-launch device matrix unless owner elevates | Not blocking by default |
| Audit/email/job/log retention | Approved and enforced in staging and production | Active Firestore TTL plus safe superadmin summaries; 605 staging records were backfilled and the empty production collections required no backfill | Privacy owner + operations owner | Completed 2026-07-14 | Closed |
| Async export queue not implemented beyond 1,000 records | Accepted design limit pending owner sign-off | Hard 1,000-registration and 10 MB caps; tested 500-record exports | Platform technical owner | Before expansion beyond local launch | Not blocking at Palacios scale if accepted |

The July 14 registry recheck found no safe nonbreaking dependency change to apply. Firebase Admin `14.1.0`, `@google-cloud/storage` `7.21.0`, and ExcelJS `4.4.0` are their latest published releases. The fixed Cloud transport releases require upstream parent-package major changes; ExcelJS has no newer release and still carries UUID 8; Next's available remediation requires the Next 16 major line. npm's suggested direct fixes are incompatible downgrades. No force fix or unsupported override was applied.

Firestore exposes managed-backup creation through schedules, not an on-demand backup-create operation. At the July 14 checkpoint the first scheduled artifact had not appeared, so the owner authorized an immediate Firestore export to the protected production backup bucket. That export/import passed. The later August 27 managed-backup restore certification below closes the scheduled-artifact follow-up.

## Blocking Acceptance Checklist

- [x] Launch owner accepts all 9 remaining moderate dependency advisory nodes with controls and the August 14, 2026 target; 0 high/critical advisories remain.
- [x] Ministry operations certifies provider-backed registration, waitlist, reminder, administrator, PDF, XLSX, and scheduled-report delivery to the approved staging recipient.
- [x] Accessibility/launch owner reported the documented native Narrator checks passed; no critical/high finding was reported.
- [x] Platform/launch owner requires App Check enforcement at launch; staging monitor-mode token generation is certified.
- [x] Operations owner approved the alert stack, recipients, thresholds, and escalation; production resources and launch-owner delivery are verified.
- [x] Privacy/operations approved retention for audit, email, terminal Scheduler, and operational records; staging TTL is active.
- [x] Launch owner directed that SMTP credential rotation be omitted; record the exception without reproducing the credential.
- [x] Bind the approved noreply credential through production Secret Manager and verify sender, delivery, authentication headers, Return-Path, support Reply-To, and the unmonitored-mailbox notice without exposing it.
- [x] Authorized reserved-domain invalid-recipient probe returned sanitized SMTP 550 before delivery; no third party was contacted.
- [x] Record a current protected Firestore export and non-destructive isolated import check; 42 churches and 1 location matched and the recovery database was removed.
- [x] Restore a scheduled managed-backup artifact in an isolated database, verify collection/representative/index evidence, and remove only the recovery database after a second identifier check; completed August 27, 2026.
- [x] Production PITR, database delete protection, managed-backup schedules, and Storage soft-delete protection are confirmed; PITR clone and Storage object recovery passed.
- [x] Production App Check token exchange and enforcement pass for Authentication, Firestore, and Storage.
- [x] Production SMTP credential is privately bound and controlled delivery/receipt/authentication headers pass.
- [x] Controlled public, church-editor, and platform-admin production smoke passes; temporary records were cleaned up.
- [x] App Hosting reports active `www` ownership/host/certificate state and path-preserving HTTPS 308 redirects pass.
- [x] Production Scheduler API/job/authentication/repeat-empty-run checks pass; the job remains paused.
- [x] Deploy and verify the committed production Firestore/Storage rules and run final controlled launch-window smoke before enabling Scheduler or opening registrations.

At the prelaunch checkpoint, owner-risk blockers were resolved and the recommendation was **CONDITIONAL GO for a controlled deployment window**. The production closure below supersedes that state; the August 27 managed-backup certification later closed the final recovery follow-up.

## Production Launch Closure — July 15, 2026

Final decision: **GO**. Production rules, the premium application revision, App Check valid-client behavior, role isolation, controlled registration/capacity, private exports, all 15 provider templates, Scheduler authentication/idempotency, enabled automatic scheduling, and Google Cloud monitoring were verified against the explicit production identifiers.

The controlled production fixture used no real church or sensitive registrant data. Its Auth user, church, representative, event/public-event, registration configuration/version/counter/registration/token/confirmation/idempotency/rate-limit/export/job records, flyer, and private exports were deleted and verified absent. Retention-safe audit, email, and operational evidence remain under the approved TTL policies.

The old uptime content matcher became false when the premium homepage copy replaced the prior phrase. Canonical HTTPS remained HTTP 200. Monitoring was corrected to use status-based availability and fresh Google checker points pass. This incident reinforces the existing rule that monitoring changes are part of the release diff and that stale alerts/content matchers trigger rollback review.

Accepted residual risks at this historical checkpoint were 9 moderate advisories through 2026-08-14, owner-supplied Narrator evidence, unavailable native Safari hardware, and bounded local-launch export/telemetry limitations. The August 27 managed-backup certification closed the previously open recovery follow-up; protected export/import, PITR clone, managed-backup restore, and Storage soft-delete recovery evidence now pass.
