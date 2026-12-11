import Image from "next/image";
import Link from "next/link";

import { buildChurchProfilePath } from "@/lib/config/site";
import {
  buildDirectionsUrl,
  formatAddress,
  getChurchCardTags,
  getChurchInitials,
  getPrimaryServiceTimeLabel,
} from "@/lib/church-utils";
import { normalizeSafeExternalHttpUrl } from "@/lib/validation/http-url";
import type { PublicChurchRecord } from "@/lib/types/directory";

export function ChurchCard({
  church,
  distanceMiles,
  isHighlighted = false,
}: {
  church: PublicChurchRecord;
  distanceMiles?: number | null;
  isHighlighted?: boolean;
}) {
  const primaryServiceTimeLabel = getPrimaryServiceTimeLabel(church);
  const keyTags = getChurchCardTags(church);
  const safeWebsiteUrl = normalizeSafeExternalHttpUrl(church.website);

  return (
    <article className={`church-card${isHighlighted ? " church-card--highlighted" : ""}`}>
      <div className="church-card__header">
        {church.logoSrc ? (
          <Image
            src={church.logoSrc}
            alt={`${church.name} logo`}
            width={72}
            height={72}
            sizes="72px"
            className="church-card__logo-image"
          />
        ) : (
          <div className="church-card__logo-fallback" aria-hidden="true">
            {getChurchInitials(church.name)}
          </div>
        )}

        <div className="church-card__header-copy">
          <div className="church-card__badge-row">
            <span className="church-card__badge">{church.denomination}</span>
            {church.isSeedContent ? <p className="church-card__sample-note">Sample listing</p> : null}
          </div>
          <h3>{church.name}</h3>
          <p className="church-card__meta">{formatAddress(church.address)}</p>
          <p className="church-card__service">
            {primaryServiceTimeLabel || "Service times coming soon"}
          </p>
          {typeof distanceMiles === "number" ? (
            <p className="church-card__distance">{distanceMiles.toFixed(1)} miles away</p>
          ) : null}
        </div>
      </div>

      <p className="church-card__description">{church.description}</p>

      <div className="church-card__summary-grid">
        <div>
          <span className="church-card__label">Primary service</span>
          <p>{primaryServiceTimeLabel || "Service times coming soon"}</p>
        </div>

        <div>
          <span className="church-card__label">Languages</span>
          <p>{church.languages.join(", ") || "Information coming soon"}</p>
        </div>
      </div>

      <div className="tag-row">
        {keyTags.map((tag) => (
          <span key={tag} className="tag">
            {tag}
          </span>
        ))}
      </div>

      <div className="church-card__actions">
        <Link href={buildChurchProfilePath(church)} className="button button--secondary">
          View Church
        </Link>
        <Link
          href={buildDirectionsUrl(church.address)}
          className="button button--ghost"
          target="_blank"
          rel="noreferrer"
        >
          Directions
        </Link>
        {safeWebsiteUrl ? (
          <Link
            href={safeWebsiteUrl}
            className="button button--ghost"
            target="_blank"
            rel="noreferrer"
          >
            Website
          </Link>
        ) : null}
      </div>
    </article>
  );
}
