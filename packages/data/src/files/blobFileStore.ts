import { BlobNotFoundError, del, head, issueSignedToken, presignUrl } from "@vercel/blob";

import type { FileStore } from "./fileStore";

// The deployed store: a private Vercel Blob store, every object under its
// random storage key. The device never holds the store's token: it PUTs and
// GETs through links signed here (`issueSignedToken` scopes a delegation to
// one key and operation, `presignUrl` signs the concrete URL), each lasting
// as long as asked. An upload link only takes up to the declared size, of the
// declared type, and may replace what its key already holds. Uploads go to
// Blob's API host, downloads to the store's own host; `blobOrigins` names both
// for the CSP.

/** Blob's API, where presigned uploads go (the SDK's default, unless overridden as the SDK allows). */
const DEFAULT_API_URL = "https://vercel.com/api/blob";

/**
 * The headers a presigned upload must carry: the object's access and type, and
 * the API version the SDK speaks (its own requests send the same).
 */
const BLOB_API_VERSION = "13";
const uploadHeaders = (type: string) => ({
  "x-vercel-blob-access": "private",
  "x-content-type": type,
  "x-api-version": BLOB_API_VERSION,
});

/** The store id inside a read-write token (`vercel_blob_rw_<store id>_<secret>`), or null. */
const storeIdOf = (token: string) => {
  const id = token.split("_")[3]?.replace(/^store_/, "");
  return id && /^[A-Za-z0-9]+$/.test(id) ? id : null;
};

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * The origins the device reaches the store's links on (Blob's API for uploads,
 * the store's private host for downloads); none without a token.
 */
export const blobOrigins = (env: NodeJS.ProcessEnv = process.env): string[] => {
  const token = env.BLOB_READ_WRITE_TOKEN?.trim();
  const storeId = token ? storeIdOf(token) : null;
  if (!storeId) return [];
  return [
    originOf(env.VERCEL_BLOB_API_URL?.trim() || DEFAULT_API_URL),
    originOf(`https://${storeId}.private.blob.vercel-storage.com`),
  ].filter((origin): origin is string => origin !== null);
};

/** The Blob store over the read-write `token`. */
export const blobFileStore = (token: string): FileStore => {
  const until = (expiresIn: number) => Date.now() + Math.ceil(expiresIn) * 1000;
  return {
    uploadUrl: async (key, { type, bytes, expiresIn }) => {
      const validUntil = until(expiresIn);
      const limits = { maximumSizeInBytes: bytes, allowedContentTypes: [type] };
      const signed = await issueSignedToken({
        token,
        pathname: key,
        operations: ["put"],
        validUntil,
        ...limits,
      });
      const { presignedUrl } = await presignUrl(signed, {
        operation: "put",
        pathname: key,
        access: "private",
        validUntil,
        // A retried begin for the same row reuses its keys, so a second PUT
        // to a key already stored must not be refused.
        allowOverwrite: true,
        ...limits,
      });
      return { url: presignedUrl, headers: uploadHeaders(type) };
    },
    downloadUrl: async (key, expiresIn) => {
      const validUntil = until(expiresIn);
      const signed = await issueSignedToken({ token, pathname: key, operations: ["get"], validUntil });
      const { presignedUrl } = await presignUrl(signed, {
        operation: "get",
        pathname: key,
        access: "private",
        validUntil,
      });
      return presignedUrl;
    },
    head: async (key) => {
      try {
        return (await head(key, { token })).size;
      } catch (error) {
        if (error instanceof BlobNotFoundError) return null;
        throw error;
      }
    },
    remove: async (key) => {
      try {
        await del(key, { token });
      } catch (error) {
        if (!(error instanceof BlobNotFoundError)) throw error;
      }
    },
  };
};
