import {
  FILE_KEY_BYTES as KEY_BYTES,
  SEAL_IV_BYTES as IV_BYTES,
  SEAL_TAG_BYTES as TAG_BYTES,
} from "./documentRules";

// The envelope a document's file is sealed in, shared by the device and the seed: each
// file under its own AES-256-GCM key (12-byte IV, ciphertext, 16-byte tag, the
// additional data bound in), that key wrapped by the group's key. Client-safe:
// Web Crypto only.

/** The additional data a document's file is sealed with. */
export const FILE_AAD = (documentId: string) => `${documentId}:file`;
/** The additional data a document's preview is sealed with. */
export const PREVIEW_AAD = (documentId: string) => `${documentId}:preview`;

/**
 * The id a document's file and preview were sealed under, for `FILE_AAD` and
 * `PREVIEW_AAD`: `sealedAs` when the row shares another document's stored bytes,
 * else its own id. The file key is still unwrapped with the document's own id.
 */
export const sealedIdOf = (doc: { id: string; sealedAs: string | null }) => doc.sealedAs ?? doc.id;

const aesKey = (raw: Uint8Array<ArrayBuffer>, use: "encrypt" | "decrypt") => {
  if (raw.byteLength !== KEY_BYTES) throw new Error(`A key is ${KEY_BYTES} bytes`);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [use]);
};

const utf8 = (text: string) => new TextEncoder().encode(text);

/** `bytes` encrypted under `key`: a random 12-byte IV, then the AES-256-GCM ciphertext bound to `aad`. */
export const seal = async (key: Uint8Array<ArrayBuffer>, bytes: Uint8Array<ArrayBuffer>, aad: string) => {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8(aad), tagLength: TAG_BYTES * 8 },
    await aesKey(key, "encrypt"),
    bytes,
  );
  const sealed = new Uint8Array(IV_BYTES + cipher.byteLength);
  sealed.set(iv);
  sealed.set(new Uint8Array(cipher), IV_BYTES);
  return sealed;
};

/** What `seal` sealed; throws on another key, another `aad` or any changed byte. */
export const open = async (key: Uint8Array<ArrayBuffer>, sealed: Uint8Array<ArrayBuffer>, aad: string) => {
  if (sealed.byteLength < IV_BYTES + TAG_BYTES) throw new Error("Not a sealed file");
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: sealed.slice(0, IV_BYTES),
      additionalData: utf8(aad),
      tagLength: TAG_BYTES * 8,
    },
    await aesKey(key, "decrypt"),
    sealed.slice(IV_BYTES),
  );
  return new Uint8Array(plain);
};

export const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const fromBase64Url = (text: string) => {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

/** The file key sealed under the group's key for one document (base64url). */
export const wrapFileKey = async (
  groupKey: Uint8Array<ArrayBuffer>,
  fileKey: Uint8Array<ArrayBuffer>,
  documentId: string,
) => toBase64Url(await seal(groupKey, fileKey, documentId));

/** The file key `wrapFileKey` wrapped; throws for another group key or document. */
export const unwrapFileKey = (groupKey: Uint8Array<ArrayBuffer>, wrapped: string, documentId: string) =>
  open(groupKey, fromBase64Url(wrapped), documentId);
