"use server";

import { applyUpdateReviewDecision, type UpdateReviewState } from "@/lib/admin-update-review";
import { requireAdminUser } from "@/lib/firebase/session";
import { getChurchUpdateRequestById } from "@/lib/repositories/firebase-update-request-repository";
import {
  approveUpdateRequest,
  denyUpdateRequest,
  requestUpdateChanges,
} from "@/lib/services/admin-update-review-service";

export async function saveUpdateReviewDecisionAction(
  _previousState: UpdateReviewState,
  formData: FormData,
): Promise<UpdateReviewState> {
  // Authentication redirects must remain outside the handled workflow errors.
  const user = await requireAdminUser("/admin/updates");
  if (user?.profile?.role !== "admin") {
    return { outcome: "error", message: "Administrator access is required to review updates." };
  }
  const adminUserId = user.profile.id;
  return applyUpdateReviewDecision(formData, {
    getStatus: async (id) => (await getChurchUpdateRequestById(id))?.status ?? null,
    approve: (updateRequestId) => approveUpdateRequest({ updateRequestId, adminUserId }),
    deny: (updateRequestId, adminMessage) => denyUpdateRequest({ updateRequestId, adminUserId, adminMessage }),
    requestChanges: (updateRequestId, adminMessage) => requestUpdateChanges({ updateRequestId, adminUserId, adminMessage }),
  });
}
