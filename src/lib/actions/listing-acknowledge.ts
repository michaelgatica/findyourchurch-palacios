"use server";

import { buildChurchProfilePath } from "@/lib/config/site";
import { acknowledgeChurchListingByToken } from "@/lib/services/listing-verification-service";

export interface ListingAcknowledgeActionState {
  status: "ready" | "acknowledged" | "archived" | "invalid" | "error";
  churchName?: string;
  churchPath?: string;
  message?: string;
}

export async function confirmListingAcknowledgementAction(
  previousState: ListingAcknowledgeActionState,
  formData: FormData,
): Promise<ListingAcknowledgeActionState> {
  const token = String(formData.get("token") ?? "").trim();

  if (!token) {
    return {
      status: "invalid",
      message: "This listing confirmation link is missing or incomplete.",
    };
  }

  try {
    const result = await acknowledgeChurchListingByToken(token);

    if (result.status === "acknowledged" && result.church) {
      return {
        status: "acknowledged",
        churchName: result.church.name,
        churchPath: buildChurchProfilePath(result.church),
        message: "Thank you for confirming this church listing as active.",
      };
    }

    if (result.status === "archived") {
      return {
        status: "archived",
        churchName: result.church?.name ?? previousState.churchName,
        message: "This church listing has already been archived from the public directory.",
      };
    }

    return {
      status: "invalid",
      message: "This listing confirmation link may be expired, invalid, or already used.",
    };
  } catch {
    return {
      status: "error",
      churchName: previousState.churchName,
      churchPath: previousState.churchPath,
      message: "We could not confirm this listing right now. Please try again in a moment.",
    };
  }
}
