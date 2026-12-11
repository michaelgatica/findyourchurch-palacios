"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  confirmListingAcknowledgementAction,
  type ListingAcknowledgeActionState,
} from "@/lib/actions/listing-acknowledge";

interface ListingAcknowledgeFormProps {
  token: string;
  churchName: string;
  churchPath: string;
  locationLabel?: string;
}

export function ListingAcknowledgeForm({
  token,
  churchName,
  churchPath,
  locationLabel,
}: ListingAcknowledgeFormProps) {
  const initialState: ListingAcknowledgeActionState = {
    status: "ready",
    churchName,
    churchPath,
  };
  const [state, action, pending] = useActionState(
    confirmListingAcknowledgementAction,
    initialState,
  );

  if (state.status === "acknowledged") {
    return (
      <div className="info-card info-card--soft" role="status">
        <p className="eyebrow eyebrow--gold">Listing confirmed</p>
        <h1>Thank you for confirming {state.churchName ?? churchName}</h1>
        <p>
          We marked this church listing as active so it can remain visible in the public directory.
        </p>
        <div className="button-row">
          <Link href={state.churchPath ?? churchPath} className="button button--primary">
            View church listing
          </Link>
          <Link href="/portal/login" className="button button--ghost">
            Sign in to manage listing
          </Link>
        </div>
      </div>
    );
  }

  if (state.status === "archived") {
    return (
      <div className="info-card info-card--soft" role="status">
        <p className="eyebrow eyebrow--gold">Listing archived</p>
        <h1>This confirmation link is no longer active</h1>
        <p>
          This church listing has already been archived from the public directory. If the church is
          still active, please contact us so we can help restore the listing.
        </p>
        <div className="button-row">
          <Link href="/contact" className="button button--primary">
            Contact us
          </Link>
          <Link href="/churches" className="button button--ghost">
            Browse churches
          </Link>
        </div>
      </div>
    );
  }

  if (state.status === "invalid") {
    return (
      <div className="info-card info-card--soft" role="alert">
        <p className="eyebrow eyebrow--gold">Link unavailable</p>
        <h1>This listing confirmation link could not be used</h1>
        <p>
          {state.message ??
            "The link may be missing, expired, or already replaced. If you need help confirming a listing, please contact us and we will gladly assist you."}
        </p>
        <div className="button-row">
          <Link href="/contact" className="button button--primary">
            Contact us
          </Link>
          <Link href="/churches" className="button button--ghost">
            Browse churches
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="info-card info-card--soft">
      <p className="eyebrow eyebrow--gold">Confirm Active Listing</p>
      <h1>Confirm {churchName} is still active</h1>
      <p>
        {locationLabel ? `${locationLabel} — ` : ""}Select the button below to confirm that this
        church listing is still active and should remain visible in the public directory.
      </p>
      {state.status === "error" && state.message ? (
        <div className="form-alert" role="alert">
          {state.message}
        </div>
      ) : null}
      <form action={action} className="button-row">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="button button--primary" disabled={pending}>
          {pending ? "Confirming listing..." : "Confirm listing is active"}
        </button>
        <Link href={churchPath} className="button button--ghost">
          View church listing
        </Link>
      </form>
    </div>
  );
}
