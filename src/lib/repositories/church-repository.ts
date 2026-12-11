import { unstable_cache } from "next/cache";

import {
  publicChurchDataCacheTag,
  publicChurchDataRevalidateSeconds,
} from "@/lib/public-cache";
import { toPublicChurchRecord } from "@/lib/public-church-record";
import {
  getChurchByCustomShareSlugFromFirebase,
  getChurchByRouteFromFirebase,
  getDirectoryFilterOptionsFromFirebase,
  getChurchBySlugFromFirebase,
  getPublishedChurchesFromFirebase,
} from "@/lib/repositories/firebase-church-repository";
import {
  getChurchByCustomShareSlugLocally,
  getChurchByRouteLocally,
  getDirectoryFilterOptionsLocally,
  getChurchBySlugLocally,
  getLaunchContextLocally,
  getPublishedChurchesLocally,
} from "@/lib/repositories/local-church-repository";
import { getRepositoryMode } from "@/lib/repositories/repository-mode";

function canUseLocalSeedFallback() {
  return process.env.NODE_ENV !== "production";
}

const getCachedPublishedChurchesFromFirebase = unstable_cache(
  async () => (await getPublishedChurchesFromFirebase()).map(toPublicChurchRecord),
  ["public-published-churches-v2"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedChurchBySlugFromFirebase = unstable_cache(
  async (churchSlug: string) => {
    const church = await getChurchBySlugFromFirebase(churchSlug);
    return church ? toPublicChurchRecord(church) : null;
  },
  ["public-church-by-slug-v2"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedChurchByCustomShareSlugFromFirebase = unstable_cache(
  async (customShareSlug: string) => {
    const church = await getChurchByCustomShareSlugFromFirebase(customShareSlug);
    return church ? toPublicChurchRecord(church) : null;
  },
  ["public-church-by-custom-share-slug-v2"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedChurchByRouteFromFirebase = unstable_cache(
  async (stateCode: string, citySlug: string, churchSlug: string) => {
    const church = await getChurchByRouteFromFirebase({ stateCode, citySlug, churchSlug });
    return church ? toPublicChurchRecord(church) : null;
  },
  ["public-church-by-route-v2"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedDirectoryFilterOptionsFromFirebase = unstable_cache(
  async () => getDirectoryFilterOptionsFromFirebase(),
  ["public-directory-filter-options-v1"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

export async function getPublishedChurches() {
  if (getRepositoryMode() === "firebase") {
    const churches = await getCachedPublishedChurchesFromFirebase();

    if (churches.length > 0 || !canUseLocalSeedFallback()) {
      return churches.map(toPublicChurchRecord);
    }
  }

  if (!canUseLocalSeedFallback()) {
    return [];
  }

  return (await getPublishedChurchesLocally()).map(toPublicChurchRecord);
}

export async function getChurchBySlug(churchSlug: string) {
  if (getRepositoryMode() === "firebase") {
    const church = await getCachedChurchBySlugFromFirebase(churchSlug);

    if (church || !canUseLocalSeedFallback()) {
      return church ? toPublicChurchRecord(church) : null;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return null;
  }

  const church = await getChurchBySlugLocally(churchSlug);
  return church ? toPublicChurchRecord(church) : null;
}

export async function getChurchByCustomShareSlug(customShareSlug: string) {
  if (getRepositoryMode() === "firebase") {
    const church = await getCachedChurchByCustomShareSlugFromFirebase(customShareSlug);

    if (church || !canUseLocalSeedFallback()) {
      return church ? toPublicChurchRecord(church) : null;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return null;
  }

  const church = await getChurchByCustomShareSlugLocally(customShareSlug);
  return church ? toPublicChurchRecord(church) : null;
}

export async function getChurchByRoute(input: {
  stateCode: string;
  citySlug: string;
  churchSlug: string;
}) {
  if (getRepositoryMode() === "firebase") {
    const church = await getCachedChurchByRouteFromFirebase(
      input.stateCode,
      input.citySlug,
      input.churchSlug,
    );

    if (church || !canUseLocalSeedFallback()) {
      return church ? toPublicChurchRecord(church) : null;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return null;
  }

  const church = await getChurchByRouteLocally(input);
  return church ? toPublicChurchRecord(church) : null;
}

export async function getDirectoryFilterOptions() {
  if (getRepositoryMode() === "firebase") {
    const filterOptions = await getCachedDirectoryFilterOptionsFromFirebase();

    if (
      filterOptions.denominations.length > 0 ||
      filterOptions.worshipStyles.length > 0 ||
      !canUseLocalSeedFallback()
    ) {
      return filterOptions;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return {
      denominations: [],
      worshipStyles: [],
    };
  }

  return getDirectoryFilterOptionsLocally();
}

export async function getLaunchContext() {
  return getLaunchContextLocally();
}
