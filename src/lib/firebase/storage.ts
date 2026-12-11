import { randomUUID } from "crypto";
import path from "path";

import { getFirebaseAdminBucket } from "@/lib/firebase/admin";
import {
  assertFirebaseStorageConfig,
  getFirebaseProjectId,
  getFirebaseStorageBucketName,
} from "@/lib/firebase/config";
import type { UploadAssetRecord } from "@/lib/types/directory";
import type { EventFlyerImage } from "@/lib/types/events";
import type { ValidatedEventFlyerUpload } from "@/lib/validation/event-management";
import type { ValidatedUploadFile } from "@/lib/validation/church-submission";

type FirebaseAdminBucket = NonNullable<ReturnType<typeof getFirebaseAdminBucket>>;
type DownloadUrlDetails =
  | string
  | {
      token: string;
      url: string;
    }
  | undefined;

export class FirebaseStorageConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirebaseStorageConfigurationError";
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function isFirebaseStorageConfigurationError(error: unknown) {
  return error instanceof FirebaseStorageConfigurationError;
}

export function getFirebaseStorageSetupHint() {
  const projectId = getFirebaseProjectId();
  const modernBucketExample = projectId
    ? `${projectId}.firebasestorage.app`
    : "PROJECT_ID.firebasestorage.app";
  const legacyBucketExample = projectId
    ? `${projectId}.appspot.com`
    : "PROJECT_ID.appspot.com";

  return [
    "Enable Cloud Storage for Firebase in Firebase Console and confirm the default bucket exists.",
    "Copy the bucket name exactly as shown in the bucket URL, but omit the gs:// prefix.",
    `Newer Firebase projects usually use ${modernBucketExample}. Older default buckets may use ${legacyBucketExample}.`,
  ].join(" ");
}

function createFirebaseStorageConfigurationError(
  summary: string,
  error?: unknown,
) {
  const errorMessage = error ? getErrorMessage(error) : undefined;
  const detail = errorMessage ? ` ${errorMessage}` : "";

  return new FirebaseStorageConfigurationError(
    `${summary}${detail} ${getFirebaseStorageSetupHint()}`.trim(),
  );
}

function buildDownloadUrl(storagePath: string): DownloadUrlDetails {
  const bucketName = getFirebaseStorageBucketName();

  if (!bucketName) {
    return undefined;
  }

  const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;

  if (emulatorHost) {
    return `http://${emulatorHost}/v0/b/${bucketName}/o/${encodeURIComponent(
      storagePath,
    )}?alt=media`;
  }

  const downloadToken = randomUUID();

  return {
    token: downloadToken,
    url: `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(
      storagePath,
    )}?alt=media&token=${downloadToken}`,
  };
}

function buildStoredName(
  uploadFile: ValidatedUploadFile,
  index: number,
  uniqueToken?: string,
) {
  const suffix = uniqueToken ? `-${uniqueToken}` : "";
  return uploadFile.kind === "logo"
    ? `church-logo${suffix}${uploadFile.extension}`
    : `church-photo-${index + 1}${suffix}${uploadFile.extension}`;
}

export function buildSubmissionStoragePath(
  submissionId: string,
  uploadFile: ValidatedUploadFile,
  index: number,
) {
  const storedName = buildStoredName(uploadFile, index);
  const folder = uploadFile.kind === "logo" ? "logo" : "photos";

  return {
    storedName,
    storagePath: path
      .join("church-submissions", submissionId, folder, storedName)
      .replace(/\\/g, "/"),
  };
}

export function buildChurchStoragePath(
  churchId: string,
  uploadFile: ValidatedUploadFile,
  index: number,
  options?: {
    uniqueToken?: string;
  },
) {
  const storedName = buildStoredName(uploadFile, index, options?.uniqueToken);
  const folder = uploadFile.kind === "logo" ? "logo" : "photos";

  return {
    storedName,
    storagePath: path.join("churches", churchId, folder, storedName).replace(/\\/g, "/"),
  };
}

export function buildEventFlyerStoragePath(input: {
  churchId: string;
  eventId: string;
  uploadFile: ValidatedEventFlyerUpload;
}) {
  const safeEventId = input.eventId.replace(/[^a-zA-Z0-9_-]/g, "");
  const storedName = `event-flyer-${Date.now()}-${randomUUID()}${input.uploadFile.extension}`;

  return {
    storedName,
    storagePath: path
      .join("churches", input.churchId, "events", safeEventId, "flyer", storedName)
      .replace(/\\/g, "/"),
  };
}

async function getVerifiedFirebaseAdminBucket(): Promise<FirebaseAdminBucket> {
  const bucketName = getFirebaseStorageBucketName();

  if (!assertFirebaseStorageConfig()) {
    throw createFirebaseStorageConfigurationError(
      "Firebase Storage is not configured for uploads.",
    );
  }

  const bucket = getFirebaseAdminBucket();

  if (!bucket || !bucketName) {
    throw createFirebaseStorageConfigurationError(
      "Firebase Storage bucket initialization failed.",
    );
  }

  try {
    const [exists] = await bucket.exists();

    if (!exists) {
      throw createFirebaseStorageConfigurationError(
        `Configured Firebase Storage bucket "${bucketName}" does not exist.`,
      );
    }
  } catch (error) {
    if (isFirebaseStorageConfigurationError(error)) {
      throw error;
    }

    const normalizedErrorMessage = getErrorMessage(error).toLowerCase();

    if (normalizedErrorMessage.includes("specified bucket does not exist")) {
      throw createFirebaseStorageConfigurationError(
        `Configured Firebase Storage bucket "${bucketName}" does not exist.`,
        error,
      );
    }

    if (
      normalizedErrorMessage.includes("firebasestorage.googleapis.com") &&
      normalizedErrorMessage.includes("disabled")
    ) {
      throw createFirebaseStorageConfigurationError(
        "The Cloud Storage for Firebase API is disabled for this project.",
        error,
      );
    }

    throw createFirebaseStorageConfigurationError(
      `Unable to access the configured Firebase Storage bucket "${bucketName}".`,
      error,
    );
  }

  return bucket;
}

async function uploadBufferToFirebaseStorage(
  bucket: FirebaseAdminBucket,
  storagePath: string,
  storedName: string,
  uploadFile: ValidatedUploadFile,
  index: number,
  options?: {
    id?: string;
  },
): Promise<UploadAssetRecord> {
  const file = bucket.file(storagePath);
  const publicDownload = buildDownloadUrl(storagePath);
  const tokenizedDownload =
    typeof publicDownload === "object" && publicDownload !== null ? publicDownload : null;
  const resolvedDownloadUrl =
    typeof publicDownload === "string" ? publicDownload : tokenizedDownload?.url;
  const metadata =
    tokenizedDownload
      ? {
          contentType: uploadFile.mimeType,
          metadata: {
            firebaseStorageDownloadTokens: tokenizedDownload.token,
          },
        }
      : {
          contentType: uploadFile.mimeType,
        };

  await file.save(uploadFile.buffer, {
    resumable: false,
    metadata,
  });

  return {
    id: options?.id ?? `${uploadFile.kind}-${index + 1}`,
    kind: uploadFile.kind,
    originalName: uploadFile.originalName,
    storedName,
    relativePath: storagePath,
    storagePath,
    downloadUrl: resolvedDownloadUrl,
    backend: "firebase",
    mimeType: uploadFile.mimeType,
    size: uploadFile.size,
    width: uploadFile.width,
    height: uploadFile.height,
  };
}

async function uploadEventFlyerBufferToFirebaseStorage(input: {
  bucket: FirebaseAdminBucket;
  churchId: string;
  eventId: string;
  uploadFile: ValidatedEventFlyerUpload;
  alt: string;
}): Promise<EventFlyerImage> {
  const { storedName, storagePath } = buildEventFlyerStoragePath({
    churchId: input.churchId,
    eventId: input.eventId,
    uploadFile: input.uploadFile,
  });
  const file = input.bucket.file(storagePath);
  const publicDownload = buildDownloadUrl(storagePath);
  const tokenizedDownload =
    typeof publicDownload === "object" && publicDownload !== null ? publicDownload : null;
  const resolvedDownloadUrl =
    typeof publicDownload === "string" ? publicDownload : tokenizedDownload?.url;
  const metadata =
    tokenizedDownload
      ? {
          contentType: input.uploadFile.mimeType,
          metadata: {
            firebaseStorageDownloadTokens: tokenizedDownload.token,
          },
        }
      : {
          contentType: input.uploadFile.mimeType,
        };

  await file.save(input.uploadFile.buffer, {
    resumable: false,
    metadata,
  });

  return {
    id: "event-flyer",
    src: resolvedDownloadUrl ?? storagePath,
    alt: input.alt,
    caption: undefined,
    sortOrder: 1,
    storagePath,
    downloadUrl: resolvedDownloadUrl,
    mimeType: input.uploadFile.mimeType,
    size: input.uploadFile.size,
    width: input.uploadFile.width,
    height: input.uploadFile.height,
  };
}

export async function verifyFirebaseStorageBucketConnection() {
  const bucket = await getVerifiedFirebaseAdminBucket();
  const [metadata] = await bucket.getMetadata();

  return {
    bucketName: bucket.name,
    location: metadata.location,
    storageClass: metadata.storageClass,
  };
}

export async function runFirebaseStorageUploadSmokeTest() {
  const bucket = await getVerifiedFirebaseAdminBucket();
  const storagePath = path
    .join("healthchecks", "storage", `${Date.now()}-${randomUUID()}.txt`)
    .replace(/\\/g, "/");
  const file = bucket.file(storagePath);

  try {
    await file.save(Buffer.from("Find Your Church Firebase Storage smoke test", "utf8"), {
      resumable: false,
      metadata: {
        contentType: "text/plain",
        cacheControl: "no-store",
      },
    });
  } catch (error) {
    throw createFirebaseStorageConfigurationError(
      "Firebase Storage upload test failed.",
      error,
    );
  }

  try {
    await file.delete();
  } catch (error) {
    throw createFirebaseStorageConfigurationError(
      `Firebase Storage upload succeeded, but cleanup failed for "${storagePath}".`,
      error,
    );
  }

  return {
    bucketName: bucket.name,
    storagePath,
  };
}

export async function uploadSubmissionAssetsToFirebaseStorage(
  submissionId: string,
  uploads: {
    churchLogo?: ValidatedUploadFile;
    churchPhotos: ValidatedUploadFile[];
  },
) {
  const pendingUploads = [
    ...(uploads.churchLogo ? [uploads.churchLogo] : []),
    ...uploads.churchPhotos,
  ];

  if (pendingUploads.length === 0) {
    return [];
  }

  const bucket = await getVerifiedFirebaseAdminBucket();

  return Promise.all(
    pendingUploads.map((uploadFile, index) => {
      const { storedName, storagePath } = buildSubmissionStoragePath(
        submissionId,
        uploadFile,
        index,
      );

      return uploadBufferToFirebaseStorage(
        bucket,
        storagePath,
        storedName,
        uploadFile,
        index,
      );
    }),
  );
}

export async function uploadChurchAssetsToFirebaseStorage(
  churchId: string,
  uploads: {
    churchLogo?: ValidatedUploadFile;
    churchPhotos: ValidatedUploadFile[];
  },
) {
  const pendingUploads = [
    ...(uploads.churchLogo ? [uploads.churchLogo] : []),
    ...uploads.churchPhotos,
  ];

  if (pendingUploads.length === 0) {
    return [];
  }

  const bucket = await getVerifiedFirebaseAdminBucket();

  return Promise.all(
    pendingUploads.map((uploadFile, index) => {
      const uniqueSuffix = randomUUID();
      const { storedName, storagePath } = buildChurchStoragePath(
        churchId,
        uploadFile,
        index,
        {
          uniqueToken: `${Date.now()}-${uniqueSuffix}`,
        },
      );

      return uploadBufferToFirebaseStorage(
        bucket,
        storagePath,
        storedName,
        uploadFile,
        index,
        {
          id: `${uploadFile.kind}-${uniqueSuffix}`,
        },
      );
    }),
  );
}

export async function uploadEventFlyerToFirebaseStorage(input: {
  churchId: string;
  eventId: string;
  uploadFile: ValidatedEventFlyerUpload;
  alt: string;
}) {
  const bucket = await getVerifiedFirebaseAdminBucket();

  return uploadEventFlyerBufferToFirebaseStorage({
    bucket,
    churchId: input.churchId,
    eventId: input.eventId,
    uploadFile: input.uploadFile,
    alt: input.alt,
  });
}

export async function deleteFirebaseStorageObjectIfPresent(storagePath?: string | null) {
  if (!storagePath) {
    return false;
  }

  const bucket = await getVerifiedFirebaseAdminBucket();
  const file = bucket.file(storagePath);

  try {
    const [exists] = await file.exists();

    if (!exists) {
      return false;
    }

    await file.delete();
    return true;
  } catch (error) {
    throw createFirebaseStorageConfigurationError(
      `Unable to delete Firebase Storage object "${storagePath}".`,
      error,
    );
  }
}

export function buildPrivateEventExportStoragePath(input: {
  churchId: string;
  eventId: string;
  exportId: string;
  extension: "pdf" | "xlsx";
}) {
  const safeSegment = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "");
  return path
    .join(
      "private",
      "event-exports",
      safeSegment(input.churchId),
      safeSegment(input.eventId),
      `${safeSegment(input.exportId)}.${input.extension}`,
    )
    .replace(/\\/g, "/");
}

export async function uploadPrivateEventExport(input: {
  churchId: string;
  eventId: string;
  exportId: string;
  extension: "pdf" | "xlsx";
  contentType: string;
  buffer: Buffer;
}) {
  const bucket = await getVerifiedFirebaseAdminBucket();
  const storagePath = buildPrivateEventExportStoragePath(input);
  await bucket.file(storagePath).save(input.buffer, {
    resumable: false,
    metadata: {
      contentType: input.contentType,
      cacheControl: "private, no-store, max-age=0",
      metadata: {
        exportId: input.exportId,
        churchId: input.churchId,
        eventId: input.eventId,
      },
    },
  });
  return storagePath;
}

export async function downloadPrivateEventExport(storagePath: string) {
  if (!storagePath.startsWith("private/event-exports/")) {
    throw new Error("The requested export path is not valid.");
  }
  const bucket = await getVerifiedFirebaseAdminBucket();
  const [buffer] = await bucket.file(storagePath).download();
  return buffer;
}
