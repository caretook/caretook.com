import { BlobNotFoundError, del, get, head, issueSignedToken, presignUrl } from "@vercel/blob";

import type { FileStore } from "./fileStore";

// The deployed store: a private Vercel Blob store, every object under its
// random storage key. The device never holds the store's token: it PUTs and
// GETs through links signed here (`issueSignedToken` scopes a delegation to
// one key and operation, `presignUrl` signs the concrete URL), each lasting
// as long as asked. An upload link only takes up to the declared size, of the
// declared type, and may replace what its key already holds. Uploads go to
// Blob's API host, downloads to the store's own host; `blobOrigins` names both
// for the CSP.

// What `@vercel/blob` 2.9.0 does with the token and the API URL, copied: the
// SDK exports none of `getApiUrl`, `parseStoreIdFromReadWriteToken` or
// `constructBlobUrl`, and its own reads go to `process.env`. Recheck on an
// SDK upgrade (its `dist/chunk-*.js`, "src/helpers.ts").

/** Blob's API, where presigned uploads go, unless the SDK's override is set. */
const DEFAULT_API_URL = "https://vercel.com/api/blob";
const apiUrlOf = (env: NodeJS.ProcessEnv) =>
  env.VERCEL_BLOB_API_URL?.trim() || env.NEXT_PUBLIC_VERCEL_BLOB_API_URL?.trim() || DEFAULT_API_URL;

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

/**
 * The store id inside a read-write token (`vercel_blob_rw_<store id>_<secret>`,
 * its fourth `_` part, as the SDK reads it), or null when that part can't be a host.
 */
const storeIdOf = (token: string) => {
  const id = token.split("_")[3];
  return id && /^[A-Za-z0-9]+$/.test(id) ? id : null;
};

/** Tokens already warned about, so a bad one logs once, not on every response. */
const warnedTokens = new Set<string>();

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * The origins the device reaches the store's links on (Blob's API for uploads,
 * the store's private host for downloads); none without a token, or with
 * one that names no store (logged once).
 */
export const blobOrigins = (env: NodeJS.ProcessEnv = process.env): string[] => {
  const token = env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) return [];
  const storeId = storeIdOf(token);
  if (!storeId) {
    if (!warnedTokens.has(token)) {
      warnedTokens.add(token);
      // The store still serves links (`fileStore`), but the CSP lets the device reach neither host.
      console.warn(
        "[caretook] files: BLOB_READ_WRITE_TOKEN names no store, so the CSP allows no Blob origins",
      );
    }
    return [];
  }
  return [originOf(apiUrlOf(env)), originOf(`https://${storeId}.private.blob.vercel-storage.com`)].filter(
    (origin): origin is string => origin !== null,
  );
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
    read: async (key) => {
      const found = await get(key, { access: "private", token });
      return found?.stream ? new Uint8Array(await new Response(found.stream).arrayBuffer()) : null;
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
