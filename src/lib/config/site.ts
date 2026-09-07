import type { Metadata } from "next";
import { isProductionAppEnvironment } from "@/lib/app-environment";

import {
  getActiveLaunchCity,
  getActiveLaunchMarket,
  getCitiesForLaunchMarket,
  getCountyById,
  getStateById,
} from "@/lib/data/locations";

export {
  buildChurchClaimPath,
  buildChurchProfilePath,
  buildChurchSharePath,
  isReservedChurchShareSlug,
  normalizeChurchShareSlug,
} from "@/lib/church-routing";

export const platformConfig = {
  platformName: "Find Your Church",
  rootDomain: "findyourchurch.org",
  ministryName: "El Roi Digital Ministries",
  ministrySupportEmail: "support@elroidigital.org",
  organizationDescription:
    "Find Your Church is a ministry project powered by El Roi Digital Ministries.",
  platformDescription:
    "Find Your Church is a ministry project powered by El Roi Digital Ministries to help churches be searchable, visible, and easier to connect with.",
  donationDescription:
    "Find Your Church is offered as a donation-supported ministry project. Many church directory and ministry technology platforms charge monthly or yearly fees for enhanced listings, directory tools, or visibility. Our desire is different: we do not want cost to keep a church from being searchable, visible, and easy to connect with.",
  donationFollowup:
    "If your church is able to support this work with a donation, it would be deeply appreciated and will help us continue serving churches and expanding this ministry. If your church is unable to give at this time, we completely understand. Your church can still be listed. We believe God will provide through those who are able.",
  ministryDonationUrl: "https://elroidigital.org/donate.html",
  brandColors: {
    deepGreen: "#0B4A24",
    darkGreen: "#06381C",
    gold: "#D9A21B",
    softGold: "#E3B437",
    white: "#FFFFFF",
    lightBackground: "#F7F5EF",
  },
  donationEmbedFormPath: "/embed/donation-form/helping-churches-reach-people-through-technology",
} as const;

const defaultZeffyHost = "https://www.zeffy.com";
const activeLaunchMarket = getActiveLaunchMarket();
const activeLaunchCity = getActiveLaunchCity();
const activeLaunchState = getStateById(activeLaunchMarket.stateId);
const activeLaunchCounty = getCountyById(activeLaunchCity.countyId);
const activeMarketCities = getCitiesForLaunchMarket(activeLaunchMarket);
const nearbyCommunityNames = activeMarketCities
  .filter((city) => city.id !== activeLaunchCity.id)
  .map((city) => city.name);
const defaultOpenGraphImage = activeLaunchMarket.brandAssets.socialShareImage;

if (!activeLaunchState) {
  throw new Error(`Launch market "${activeLaunchMarket.id}" is missing its state record.`);
}

export const currentLaunchMarket = activeLaunchMarket;
export const currentLaunchCities = activeMarketCities;

export const siteConfig = {
  projectName: platformConfig.platformName,
  platformName: platformConfig.platformName,
  rootDomain: platformConfig.rootDomain,
  ministryName: platformConfig.ministryName,
  organizationDescription: platformConfig.organizationDescription,
  platformDescription: platformConfig.platformDescription,
  launchMarketId: activeLaunchMarket.id,
  launchName: activeLaunchMarket.launchName,
  launchCity: activeLaunchCity.name,
  launchState: activeLaunchState.name,
  launchStateCode: activeLaunchState.code,
  launchCounty: activeLaunchCounty?.name ?? "",
  launchLocationLabel: `${activeLaunchCity.name}, ${activeLaunchState.name}`,
  launchRegionLabel:
    nearbyCommunityNames.length > 0
      ? `${activeLaunchCity.name} and nearby communities`
      : activeLaunchCity.name,
  launchAreaLabel: activeLaunchMarket.localAreaLabel,
  communityLabel: activeLaunchMarket.communityLabel,
  coveredCommunityNames: nearbyCommunityNames,
  launchDescription: activeLaunchMarket.launchDescription,
  socialShareTitle: `${activeLaunchMarket.launchName} | Find a Church Where You Can Belong`,
  socialShareDescription: `Explore churches, service times, ministries, and community events in ${activeLaunchCity.name}, ${activeLaunchState.name}, and nearby communities.`,
  directoryDescription: activeLaunchMarket.directoryDescription,
  currentListingScope: activeLaunchMarket.currentListingScope,
  launchVision: activeLaunchMarket.launchVision,
  heroTitle: activeLaunchMarket.heroTitle,
  heroLead: activeLaunchMarket.heroLead,
  heroPanelTitle: activeLaunchMarket.heroPanelTitle,
  directoryHeading: activeLaunchMarket.directoryHeading,
  directoryLead: activeLaunchMarket.directoryLead,
  donationDescription: `${activeLaunchMarket.launchName} is offered as a donation-supported ministry project. ${platformConfig.donationDescription.replace("Find Your Church is offered as a donation-supported ministry project. ", "")}`,
  donationFollowup: platformConfig.donationFollowup,
  ministryDonationUrl: platformConfig.ministryDonationUrl,
  brandColors: platformConfig.brandColors,
  brandAssets: activeLaunchMarket.brandAssets,
  contactEmail: activeLaunchMarket.contactEmail,
  adminNotificationFallbackEmails: [
    activeLaunchMarket.contactEmail,
    platformConfig.ministrySupportEmail,
  ],
  donationEmbedFormPath: platformConfig.donationEmbedFormPath,
} as const;

function getOptionalPublicEnvVar(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function areDonationsEnabled() {
  const rawValue = process.env.NEXT_PUBLIC_ENABLE_DONATIONS?.trim().toLowerCase();
  return rawValue !== "false" && rawValue !== "0" && rawValue !== "no" && rawValue !== "off";
}

export function getSiteUrl() {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();

  if (!configuredSiteUrl) {
    return "http://localhost:3000";
  }

  return configuredSiteUrl.replace(/\/$/, "");
}

export function getPlatformUrl() {
  const configuredPlatformUrl = process.env.NEXT_PUBLIC_PLATFORM_URL?.trim();

  if (!configuredPlatformUrl) {
    return getSiteUrl();
  }

  return configuredPlatformUrl.replace(/\/$/, "");
}

export function buildAbsoluteUrl(pathname = "/") {
  if (/^https?:\/\//i.test(pathname)) {
    return pathname;
  }

  const safePath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${getSiteUrl()}${safePath}`;
}

export function buildMetadataImageUrl(imagePath = defaultOpenGraphImage.src) {
  if (/^https?:\/\//i.test(imagePath)) {
    return imagePath;
  }

  return buildAbsoluteUrl(imagePath);
}

export function getDonationUrl() {
  if (!areDonationsEnabled()) {
    return null;
  }

  const configuredDonationUrl = getOptionalPublicEnvVar("NEXT_PUBLIC_DONATION_URL");

  if (configuredDonationUrl) {
    return configuredDonationUrl;
  }

  const donationEmbedUrl = getDonationEmbedUrl();

  if (!donationEmbedUrl) {
    return null;
  }

  return `${donationEmbedUrl}?modal=true`;
}

export function getDonationEmbedFormPath() {
  if (!areDonationsEnabled()) {
    return null;
  }

  return getOptionalPublicEnvVar("NEXT_PUBLIC_ZEFFY_FORM_PATH") ?? siteConfig.donationEmbedFormPath;
}

export function getDonationEmbedUrl() {
  const donationEmbedFormPath = getDonationEmbedFormPath();

  if (!donationEmbedFormPath) {
    return null;
  }

  if (/^https?:\/\//i.test(donationEmbedFormPath)) {
    return donationEmbedFormPath;
  }

  return `${defaultZeffyHost}${donationEmbedFormPath}`;
}

export function getGoogleAnalyticsMeasurementId() {
  return process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || null;
}

export function getGoogleSiteVerificationToken() {
  return process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || null;
}

export function buildLaunchHomeTitle() {
  return `${siteConfig.launchName} | Find Churches in ${siteConfig.launchLocationLabel}`;
}

export function buildLaunchPageTitle(pageTitle: string) {
  return `${pageTitle} | ${siteConfig.launchName}`;
}

export function createPageMetadata({
  title,
  description,
  socialTitle,
  socialDescription,
  pathname = "/",
  imagePath,
  imageWidth,
  imageHeight,
  imageAlt,
  noIndex = false,
}: {
  title: string;
  description: string;
  socialTitle?: string;
  socialDescription?: string;
  pathname?: string;
  imagePath?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageAlt?: string;
  noIndex?: boolean;
}): Metadata {
  const resolvedSocialTitle = socialTitle ?? title;
  const resolvedSocialDescription = socialDescription ?? description;
  const usesDefaultImage = !imagePath;
  const resolvedImageUrl = buildMetadataImageUrl(imagePath ?? defaultOpenGraphImage.src);
  const resolvedImageWidth = imageWidth ?? (usesDefaultImage ? defaultOpenGraphImage.width : 512);
  const resolvedImageHeight = imageHeight ?? (usesDefaultImage ? defaultOpenGraphImage.height : 512);
  const resolvedImageAlt = imageAlt ??
    (usesDefaultImage ? defaultOpenGraphImage.alt : `${siteConfig.launchName} branding`);
  const resolvedImageType = usesDefaultImage ? defaultOpenGraphImage.type : undefined;
  const shouldPreventIndexing = noIndex || !isProductionAppEnvironment();
  const metadataImage = {
    url: resolvedImageUrl,
    secureUrl: resolvedImageUrl,
    width: resolvedImageWidth,
    height: resolvedImageHeight,
    alt: resolvedImageAlt,
    ...(resolvedImageType ? { type: resolvedImageType } : {}),
  };

  return {
    title,
    description,
    alternates: {
      canonical: pathname,
    },
    robots: shouldPreventIndexing
      ? {
          index: false,
          follow: false,
        }
      : undefined,
    openGraph: {
      title: resolvedSocialTitle,
      description: resolvedSocialDescription,
      url: buildAbsoluteUrl(pathname),
      siteName: siteConfig.launchName,
      locale: "en_US",
      type: "website",
      images: [metadataImage],
    },
    twitter: {
      card: "summary_large_image",
      title: resolvedSocialTitle,
      description: resolvedSocialDescription,
      images: [metadataImage],
    },
  };
}
