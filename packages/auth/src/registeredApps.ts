import type { AppClientIssuer, AppError } from "@caretook/data";
import type { Auth } from "./auth";

import { getDb, isError, newError, oauthAccessTokenSchema, oauthRefreshTokenSchema } from "@caretook/data";
import { isAPIError } from "better-auth/api";
import { and, eq, isNull } from "drizzle-orm";
import { APP_CLIENT_SCOPES, asStaffClientCall } from "./connectors";

// A registered app's OAuth client, made and changed through the OAuth
// plugin's own server-side endpoints with the staff member's request
// headers: the plugin generates and encrypts the secret its own way, and
// `clientPrivileges` (connectors.ts) lets the call through only inside
// `asStaffClientCall` and for a session whose account may manage apps. Every app client belongs to one
// reference, so any such staff member manages each.
//
// The client: confidential (client_secret_basic), authorization code with
// PKCE, the identity scopes only, consent not skipped (the consent step is
// where the app's terms are asked), redirect addresses https only.

/** The plugin refused (`cause`: its APIError, whose status and message the logs keep). */
const refused = (cause?: unknown): AppError =>
  newError({
    code: "registeredAppService:clientRefused",
    ...(cause === undefined ? {} : { cause }),
    ...(isAPIError(cause) ? { meta: { status: cause.status, message: cause.message } } : {}),
  });

/** The plugin's refusal (an APIError) as our error, carrying it as the cause; anything else is thrown on. */
const viaPlugin = async <T>(call: () => Promise<T>): Promise<T | AppError> => {
  try {
    return await asStaffClientCall(call);
  } catch (error) {
    if (isAPIError(error)) return refused(error);
    throw error;
  }
};

/** Whether every address is an absolute https URL. */
const allHttps = (uris: readonly string[]) =>
  uris.every((uri) => {
    try {
      return new URL(uri).protocol === "https:";
    } catch {
      return false;
    }
  });

const insecure = (): AppError => newError({ code: "registeredAppService:insecureRedirect" });

/** End every access and refresh token issued to `clientId`: they stay dead if the client comes back. */
const revokeClientTokens = async (clientId: string) => {
  const now = new Date();
  await getDb()
    .update(oauthAccessTokenSchema)
    .set({ revoked: now })
    .where(and(eq(oauthAccessTokenSchema.clientId, clientId), isNull(oauthAccessTokenSchema.revoked)));
  await getDb()
    .update(oauthRefreshTokenSchema)
    .set({ revoked: now })
    .where(and(eq(oauthRefreshTokenSchema.clientId, clientId), isNull(oauthRefreshTokenSchema.revoked)));
};

/** The `AppClientIssuer` for `registeredAppService`, acting as the staff member whose request `headers` are. */
export const appClientIssuer = (auth: Auth, headers: Headers): AppClientIssuer => {
  const patch = (
    clientId: string,
    change: { disabled?: boolean; client_name?: string; client_uri?: string; redirect_uris?: string[] },
  ) =>
    viaPlugin(() =>
      auth.api.adminUpdateOAuthClient({ body: { client_id: clientId, update: change }, headers }),
    );

  return {
    issue: async ({ name, homeUrl, redirectUris }) => {
      if (!allHttps(redirectUris)) return insecure();
      const client = await viaPlugin(() =>
        auth.api.adminCreateOAuthClient({
          body: {
            client_name: name,
            client_uri: homeUrl,
            redirect_uris: redirectUris,
            token_endpoint_auth_method: "client_secret_basic",
            grant_types: ["authorization_code"],
            response_types: ["code"],
            application_type: "web",
            scope: APP_CLIENT_SCOPES.join(" "),
            require_pkce: true,
            skip_consent: false,
          },
          headers,
        }),
      );
      if (isError(client)) return client;
      if (!client.client_secret) return refused();
      return { clientId: client.client_id, clientSecret: client.client_secret };
    },
    rotate: async (clientId) => {
      const client = await viaPlugin(() =>
        auth.api.rotateClientSecret({ body: { client_id: clientId }, headers }),
      );
      if (isError(client)) return client;
      return client.client_secret ? { clientSecret: client.client_secret } : refused();
    },
    setDisabled: async (clientId, disabled) => {
      const changed = await patch(clientId, { disabled });
      if (isError(changed)) return changed;
      if (disabled) await revokeClientTokens(clientId);
      return null;
    },
    update: async (clientId, { name, homeUrl, redirectUris }) => {
      if (redirectUris && !allHttps(redirectUris)) return insecure();
      const changed = await patch(clientId, {
        ...(name === undefined ? {} : { client_name: name }),
        ...(homeUrl === undefined ? {} : { client_uri: homeUrl }),
        ...(redirectUris === undefined ? {} : { redirect_uris: redirectUris }),
      });
      if (isError(changed)) return changed;
      return null;
    },
  };
};
