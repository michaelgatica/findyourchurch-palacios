import { unstable_cache } from "next/cache";

import {
  publicChurchDataCacheTag,
  publicChurchDataRevalidateSeconds,
} from "@/lib/public-cache";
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
  async () => getPublishedChurchesFromFirebase(),
  ["public-published-churches-v1"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedChurchBySlugFromFirebase = unstable_cache(
  async (churchSlug: string) => getChurchBySlugFromFirebase(churchSlug),
  ["public-church-by-slug-v1"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedChurchByCustomShareSlugFromFirebase = unstable_cache(
  async (customShareSlug: string) =>
    getChurchByCustomShareSlugFromFirebase(customShareSlug),
  ["public-church-by-custom-share-slug-v1"],
  {
    revalidate: publicChurchDataRevalidateSeconds,
    tags: [publicChurchDataCacheTag],
  },
);

const getCachedChurchByRouteFromFirebase = unstable_cache(
  async (stateCode: string, citySlug: string, churchSlug: string) =>
    getChurchByRouteFromFirebase({ stateCode, citySlug, churchSlug }),
  ["public-church-by-route-v1"],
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
      return churches;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return [];
  }

  return getPublishedChurchesLocally();
}

export async function getChurchBySlug(churchSlug: string) {
  if (getRepositoryMode() === "firebase") {
    const church = await getCachedChurchBySlugFromFirebase(churchSlug);

    if (church || !canUseLocalSeedFallback()) {
      return church;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return null;
  }

  return getChurchBySlugLocally(churchSlug);
}

export async function getChurchByCustomShareSlug(customShareSlug: string) {
  if (getRepositoryMode() === "firebase") {
    const church = await getCachedChurchByCustomShareSlugFromFirebase(customShareSlug);

    if (church || !canUseLocalSeedFallback()) {
      return church;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return null;
  }

  return getChurchByCustomShareSlugLocally(customShareSlug);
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
      return church;
    }
  }

  if (!canUseLocalSeedFallback()) {
    return null;
  }

  return getChurchByRouteLocally(input);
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
