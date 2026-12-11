import Link from "next/link";
import type { Metadata } from "next";

import { AdminSignOutButton } from "@/components/admin/admin-signout-button";
import { RepresentativeShell } from "@/components/portal/representative-shell";
import { PortalVerifyEmailActions } from "@/components/portal/verify-email-actions";
import { requireRepresentativePortalSession } from "@/lib/services/representative-access-service";
import { createPageMetadata, siteConfig } from "@/lib/config/site";

export const metadata: Metadata = createPageMetadata({
  title: `Church Portal | ${siteConfig.launchName}`,
  description: "Private church representative tools for Find Your Church.",
  pathname: "/portal",
  noIndex: true,
});

export default async function ProtectedPortalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const context = await requireRepresentativePortalSession("/portal");

  if (!context.representative || !context.church) {
    if (!context.authenticatedUser.emailVerified) {
      return (
        <section className="shell page-section portal-page">
          <div className="confirmation-card section-stack">
            <div>
              <p className="eyebrow eyebrow--gold">Verify Your Email</p>
              <h1>Verify your email before activating representative access</h1>
              <p>
                You are signed in as{" "}
                {context.authenticatedUser.email ?? context.profile.email}, but this email
                address has not been verified yet. Verify your email first so any pending church
                representative invitation for that address can activate automatically.
              </p>
            </div>
            <PortalVerifyEmailActions />
            <div className="button-row">
              <Link href="/churches" className="button button--ghost">
                Browse churches
              </Link>
              <AdminSignOutButton
                className="button button--secondary"
                redirectTo="/portal/login"
              />
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="shell page-section portal-page">
        <div className="confirmation-card">
          <p className="eyebrow eyebrow--gold">Access Denied</p>
          <h1>This account does not have representative access</h1>
          <p>
            You are signed in as {context.profile.email}, but this account does not currently have
            an active <strong>churchRepresentatives</strong> record.
          </p>
          <div className="button-row">
            <Link href="/churches" className="button button--ghost">
              Browse churches
            </Link>
            <AdminSignOutButton className="button button--secondary" redirectTo="/portal/login" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <RepresentativeShell
      church={context.church}
      representative={context.representative}
      representativeName={context.profile.name}
    >
      {children}
    </RepresentativeShell>
  );
}
