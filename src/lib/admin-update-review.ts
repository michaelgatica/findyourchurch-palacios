import type { ChurchUpdateRequestStatus } from "@/lib/types/directory";

export interface UpdateReviewState {
  outcome: "idle" | "success" | "error";
  message: string;
  reviewStatus?: ChurchUpdateRequestStatus;
}

interface ReviewDependencies {
  getStatus: (id: string) => Promise<ChurchUpdateRequestStatus | null>;
  approve: (id: string) => Promise<void>;
  deny: (id: string, message: string) => Promise<void>;
  requestChanges: (id: string, message: string) => Promise<void>;
}

const savedMessages = {
  approved: "Update approved. The church's information is now published.",
  denied: "Update denied. The published church information has not changed.",
  changes_requested: "Changes requested. The update is waiting for the representative.",
} as const;

// Return review feedback instead of throwing a page-level error after a submit.
// Read back the durable status if a later audit/notification step fails.
export async function applyUpdateReviewDecision(
  formData: FormData,
  dependencies: ReviewDependencies,
): Promise<UpdateReviewState> {
  const id = String(formData.get("updateRequestId") ?? "").trim();
  const decision = String(formData.get("decision") ?? "");
  const message = String(formData.get("adminMessage") ?? "").trim();
  if (!id || !["approve", "deny", "request_changes"].includes(decision)) {
    return { outcome: "error", message: "This review could not be identified. Reopen it from the updates list." };
  }
  const target = decision === "approve" ? "approved" : decision === "deny" ? "denied" : "changes_requested";
  const success = (): UpdateReviewState => ({ outcome: "success", message: savedMessages[target], reviewStatus: target });

  try {
    const current = await dependencies.getStatus(id);
    if (current === target) return success();
    if (current !== "pending_review") {
      return {
        outcome: "error",
        message: current ? "This update has already been reviewed. Check its current status before taking another action." : "This update no longer exists. Return to the updates list.",
        reviewStatus: current ?? undefined,
      };
    }
    if (decision !== "approve" && !message) {
      return { outcome: "error", message: "Enter a message for the representative before saving this decision." };
    }
    if (decision === "approve") await dependencies.approve(id);
    else if (decision === "deny") await dependencies.deny(id, message);
    else await dependencies.requestChanges(id, message);
    return success();
  } catch {
    try {
      if (await dependencies.getStatus(id) === target) return success();
    } catch {
      // Keep the page usable even if status verification is also unavailable.
    }
    return {
      outcome: "error",
      message: "We couldn't confirm this decision was saved. Check the updates list before trying again; your changes may already have been saved.",
    };
  }
}
