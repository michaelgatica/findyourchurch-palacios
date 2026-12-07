import assert from "node:assert/strict";
import { applyUpdateReviewDecision } from "../src/lib/admin-update-review";
import type { ChurchUpdateRequestStatus } from "../src/lib/types/directory";
import type { APIRequestContext } from "@playwright/test";
import { findAcceptanceSubmissions } from "../tests/production-acceptance/helpers";

async function main() {
  let status: ChurchUpdateRequestStatus | null = "pending_review";
  let writes = 0;
  const form = new FormData();
  form.set("updateRequestId", "controlled-update");
  form.set("decision", "approve");
  const dependencies = {
    getStatus: async () => status,
    approve: async () => { writes++; status = "approved"; },
    deny: async (_id: string, message: string) => { assert.equal(message, "Please correct the time."); writes++; status = "denied"; },
    requestChanges: async (_id: string, message: string) => { assert.equal(message, "Please correct the time."); writes++; status = "changes_requested"; },
  };
  assert.equal((await applyUpdateReviewDecision(form, dependencies)).outcome, "success");
  assert.equal(status, "approved");
  assert.equal((await applyUpdateReviewDecision(form, dependencies)).outcome, "success");
  assert.equal(writes, 1, "a repeated approval must not publish the old draft again");
  form.set("decision", "deny");
  assert.equal((await applyUpdateReviewDecision(form, dependencies)).reviewStatus, "approved");
  assert.equal(writes, 1, "a completed review cannot be changed by a stale form");
  status = "pending_review";
  assert.equal((await applyUpdateReviewDecision(form, dependencies)).outcome, "error");
  assert.equal(writes, 1, "denial requires an explanation");
  form.set("adminMessage", "  Please correct the time.  ");
  assert.equal((await applyUpdateReviewDecision(form, dependencies)).reviewStatus, "denied");
  status = "pending_review";
  form.set("decision", "request_changes");
  assert.equal((await applyUpdateReviewDecision(form, dependencies)).reviewStatus, "changes_requested");
  status = "pending_review";
  form.set("decision", "approve");
  const failed = await applyUpdateReviewDecision(form, { ...dependencies, approve: async () => { throw new Error("private provider detail"); } });
  assert.equal(failed.outcome, "error");
  assert.doesNotMatch(failed.message, /private provider detail/);
  const committed = await applyUpdateReviewDecision(form, { ...dependencies, approve: async () => { status = "approved"; throw new Error("follow-up failed"); } });
  assert.equal(committed.outcome, "success", "a committed approval must not appear to fail when a later step fails");
  const unavailable = await applyUpdateReviewDecision(form, { ...dependencies, getStatus: async () => { throw new Error("offline"); } });
  assert.equal(unavailable.outcome, "error");
  status = null;
  assert.match((await applyUpdateReviewDecision(form, dependencies)).message, /no longer exists/);
  console.log("Admin update review: approval, repeat click, completed review, validation, denial, changes requested, failure and saved-status recovery passed.");

  const queries: Array<{ field: string; value: string }> = [];
  const savedToken = process.env.PRODUCTION_OAUTH_ACCESS_TOKEN;
  process.env.PRODUCTION_OAUTH_ACCESS_TOKEN = "local-mock-only";
  try {
    const request = {
      post: async (_url: string, options: { data: { structuredQuery: { where: { fieldFilter: { field: { fieldPath: string }; value: { stringValue: string } } } } } }) => {
        const filter = options.data.structuredQuery.where.fieldFilter;
        queries.push({ field: filter.field.fieldPath, value: filter.value.stringValue });
        return { status: () => 200, json: async () => filter.field.fieldPath === "customShareSlug" ? [] : [{ document: { name: "projects/findyourchurch-24562/databases/findyourchurchpal/documents/churchSubmissions/exact-test" } }] };
      },
    } as unknown as APIRequestContext;
    assert.equal((await findAcceptanceSubmissions(request, "faith-harbor-acceptance-20260808143854")).length, 1, "nested and legacy matches must be deduplicated");
    assert.deepEqual(queries, [
      { field: "customShareSlug", value: "faith-harbor-acceptance-20260808143854" },
      { field: "churchDraft.customShareSlug", value: "faith-harbor-acceptance-20260808143854" },
      { field: "slug", value: "faith-harbor-acceptance-church-20260808143854" },
    ]);
    queries.length = 0;
    await findAcceptanceSubmissions(request, "real-church");
    assert.equal(queries.length, 2, "do not derive legacy test slugs from real church names");
  } finally {
    if (savedToken === undefined) delete process.env.PRODUCTION_OAUTH_ACCESS_TOKEN;
    else process.env.PRODUCTION_OAUTH_ACCESS_TOKEN = savedToken;
  }
  console.log("Acceptance cleanup lookup: nested share slug, exact legacy slug, deduplication and real-church guard passed (mocked API).");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
