"use client";

import Link from "next/link";
import { useActionState } from "react";

import { saveUpdateReviewDecisionAction } from "@/lib/actions/admin-update-decision";
import type { UpdateReviewState } from "@/lib/admin-update-review";
import type { ChurchUpdateRequestStatus } from "@/lib/types/directory";

const initialState: UpdateReviewState = { outcome: "idle", message: "" };

export function UpdateReviewActions({ updateRequestId, status }: {
  updateRequestId: string;
  status: ChurchUpdateRequestStatus;
}) {
  return <UpdateReviewForm updateRequestId={updateRequestId} status={status} saveDecision={saveUpdateReviewDecisionAction} />;
}

export function UpdateReviewForm({ updateRequestId, status, saveDecision }: {
  updateRequestId: string;
  status: ChurchUpdateRequestStatus;
  saveDecision: (previousState: UpdateReviewState, formData: FormData) => Promise<UpdateReviewState>;
}) {
  const [state, action, pending] = useActionState(saveDecision, initialState);
  const reviewStatus = state.reviewStatus ?? status;
  const canReview = reviewStatus === "pending_review";

  return (
    <div className="panel" aria-busy={pending}>
      <h2>Review actions</h2>
      {pending ? (
        <p className="form-alert form-alert--info" role="status">Saving your decision. Please wait…</p>
      ) : state.message ? (
        <p className={`form-alert${state.outcome === "success" ? " form-alert--success" : ""}`} role={state.outcome === "error" ? "alert" : "status"}>
          {state.message}
        </p>
      ) : !canReview ? (
        <p className="form-alert form-alert--info" role="status">This update is {reviewStatus.replaceAll("_", " ")}. No further review action is needed.</p>
      ) : null}
      {canReview ? (
        <fieldset disabled={pending} className="admin-review-actions">
          <legend className="sr-only">Save a review decision</legend>
          <form action={action}>
            <input type="hidden" name="updateRequestId" value={updateRequestId} />
            <input type="hidden" name="decision" value="approve" />
            <button type="submit" className="button button--primary" disabled={pending}>{pending ? "Saving…" : "Approve update"}</button>
          </form>
          <form action={action} className="submission-form">
            <input type="hidden" name="updateRequestId" value={updateRequestId} />
            <input type="hidden" name="decision" value="request_changes" />
            <label className="field field--full"><span className="field__label">Request changes</span><textarea name="adminMessage" required /></label>
            <button type="submit" className="button button--secondary" disabled={pending}>Request changes</button>
          </form>
          <form action={action} className="submission-form">
            <input type="hidden" name="updateRequestId" value={updateRequestId} />
            <input type="hidden" name="decision" value="deny" />
            <label className="field field--full"><span className="field__label">Deny update</span><textarea name="adminMessage" required /></label>
            <button type="submit" className="button button--ghost" disabled={pending}>Deny update</button>
          </form>
        </fieldset>
      ) : null}
      {state.outcome === "error" || !canReview ? <Link href="/admin/updates" className="text-link">Back to updates</Link> : null}
    </div>
  );
}
