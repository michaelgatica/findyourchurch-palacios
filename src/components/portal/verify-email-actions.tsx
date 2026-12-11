"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  reloadAndRefreshCurrentUserIdToken,
  sendCurrentUserEmailVerification,
} from "@/lib/firebase/auth-client";
import { establishFirebaseServerSession } from "@/lib/firebase/session-client";

export function PortalVerifyEmailActions() {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleResendVerification() {
    setStatusMessage(null);
    setErrorMessage(null);

    startTransition(async () => {
      try {
        await sendCurrentUserEmailVerification();
        setStatusMessage(
          "Verification email sent. Check your inbox and spam folder, then refresh access below once verified.",
        );
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "We could not send the verification email right now.",
        );
      }
    });
  }

  function handleRefreshSession() {
    setStatusMessage(null);
    setErrorMessage(null);

    startTransition(async () => {
      try {
        const idToken = await reloadAndRefreshCurrentUserIdToken();
        await establishFirebaseServerSession({ idToken });
        router.refresh();
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "We could not refresh your verification status right now.",
        );
      }
    });
  }

  return (
    <div className="section-stack">
      <div className="button-row">
        <button
          type="button"
          className="button button--primary"
          onClick={handleRefreshSession}
          disabled={isPending}
        >
          {isPending ? "Checking..." : "I verified my email — refresh access"}
        </button>
        <button
          type="button"
          className="button button--ghost"
          onClick={handleResendVerification}
          disabled={isPending}
        >
          Resend verification email
        </button>
      </div>

      {statusMessage ? <p className="field-help">{statusMessage}</p> : null}
      {errorMessage ? <p className="field-error">{errorMessage}</p> : null}
    </div>
  );
}
