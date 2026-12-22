// PKCE's pieces (RFC 7636, S256), written once for the passkey handback's three
// sides: the server plugin (./nativeHandback.ts), the app and the page it opens
// (apps/web lib/native/passkeyHandback). Pure, Web Crypto only: safe in the
// browser, so it imports nothing of the server's.

/** Is `text` a PKCE challenge or verifier in shape: base64url, 43 to 128 characters? */
export const isPkce = (text: string) => /^[A-Za-z0-9_-]{43,128}$/.test(text);

/** base64url without padding. */
export const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** SHA-256 of `text`, base64url without padding (PKCE's S256). */
export const sha256 = async (text: string): Promise<string> =>
  base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
