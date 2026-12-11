import Link from "next/link";

import { ListingAcknowledgeForm } from "@/components/listing-acknowledge-form";
import { formatAddress } from "@/lib/church-utils";
import {
  buildChurchProfilePath,
  buildLaunchPageTitle,
  createPageMetadata,
  siteConfig,
} from "@/lib/config/site";
import { previewChurchListingAcknowledgementByToken } from "@/lib/services/listing-verification-service";

export const metadata = createPageMetadata({
  title: buildLaunchPageTitle("Listing Confirmation"),
  description: `Confirm that a church listing is still active on ${siteConfig.launchName}.`,
  pathname: "/listing-acknowledge",
  noIndex: true,
});

interface ListingAcknowledgePageProps {
  searchParams: Promise<{
    token?: string;
  }>;
}

export default async function ListingAcknowledgePage({
  searchParams,
}: ListingAcknowledgePageProps) {
  const resolvedSearchParams = await searchParams;
  const token = resolvedSearchParams.token?.trim() ?? "";
  const result = token
    ? await previewChurchListingAcknowledgementByToken(token)
    : { status: "invalid" as const, church: null };

  if (result.status === "ready" && result.church) {
    return (
      <section className="shell page-section">
        <ListingAcknowledgeForm
          token={token}
          churchName={result.church.name}
          churchPath={buildChurchProfilePath(result.church)}
          locationLabel={formatAddress(result.church.address)}
        />
      </section>
    );
  }

  if (result.status === "archived") {
    return (
      <section className="shell page-section">
        <div className="info-card info-card--soft">
          <p className="eyebrow eyebrow--gold">Listing archived</p>
          <h1>This confirmation link is no longer active</h1>
          <p>
            This church listing has already been archived from the public directory. If the church
            is still active, please contact us so we can help restore the listing.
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
      </section>
    );
  }

  return (
    <section className="shell page-section">
      <div className="info-card info-card--soft">
        <p className="eyebrow eyebrow--gold">Link unavailable</p>
        <h1>This listing confirmation link could not be used</h1>
        <p>
          The link may be missing, expired, or already replaced. If you need help confirming a
          listing, please contact us and we will gladly assist you.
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
    </section>
  );
}
