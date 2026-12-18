import type { AppClientIssuer, AppError, ValidateToken } from "@caretook/data";
import type { Auth } from "./auth";

import {
  getDb,
  isError,
  logError,
  newError,
  oauthAccessTokenSchema,
  oauthClientResourceSchema,
  oauthRefreshTokenSchema,
} from "@caretook/data";
import { isAPIError } from "better-auth/api";
import { and, eq, isNull } from "drizzle-orm";
import { getAuth } from "./auth";
import { APP_CLIENT_SCOPES, apiResourceUrl, asStaffClientCall, LOCAL_AUTH_ORIGIN } from "./connectors";

// A registered app's OAuth client, made and changed through the OAuth
// plugin's own server-side endpoints with the staff member's request
// headers: the plugin generates and encrypts the secret its own way, and
// `clientPrivileges` (connectors.ts) lets the call through only inside
// `asStaffClientCall` and for a session whose account may manage apps. Every app client belongs to one
// reference, so any such staff member manages each.
//
// The client: confidential (client_secret_basic), authorization code with
// PKCE and rotating refresh tokens, the identity scopes and the API's,
// consent not skipped (the consent step is where the app's terms are asked),
// redirect addresses https only, linked to the API resource (/api/v1).
// Every change writes the client's whole definition, so a client made with
// fewer scopes gains the current ones on its app's next save.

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

/** What every app client is, written on each change (the update endpoint's share of it). */
const clientDefinition = () => ({
  grant_types: ["authorization_code" as const, "refresh_token" as const],
  response_types: ["code" as const],
  application_type: "web" as const,
  scope: APP_CLIENT_SCOPES.join(" "),
  skip_consent: false,
});

/** Whether `clientId` is linked to `resource` already. */
const isLinked = async (clientId: string, resource: string) => {
  const rows = await getDb()
    .select({ clientId: oauthClientResourceSchema.clientId })
    .from(oauthClientResourceSchema)
    .where(
      and(
        eq(oauthClientResourceSchema.clientId, clientId),
        eq(oauthClientResourceSchema.resourceId, resource),
      ),
    )
    .limit(1);
  return rows.length > 0;
};

/** The `AppClientIssuer` for `registeredAppService`, acting as the staff member whose request `headers` are. */
export const appClientIssuer = (auth: Auth, headers: Headers): AppClientIssuer => {
  const api = apiResourceUrl(auth.options.baseURL ?? LOCAL_AUTH_ORIGIN);

  // Linking twice throws (the plugin doesn't recognise our driver's
  // duplicate-key error), so a client is linked only while it isn't.
  const linkToApi = async (clientId: string) => {
    if (await isLinked(clientId, api)) return null;
    const linked = await viaPlugin(() =>
      auth.api.adminLinkClientResource({ params: { identifier: api, client_id: clientId }, headers }),
    );
    return isError(linked) ? linked : null;
  };

  const patch = async (
    clientId: string,
    change: { disabled?: boolean; client_name?: string; client_uri?: string; redirect_uris?: string[] },
  ) => {
    const changed = await viaPlugin(() =>
      auth.api.adminUpdateOAuthClient({
        body: { client_id: clientId, update: { ...clientDefinition(), ...change } },
        headers,
      }),
    );
    if (isError(changed)) return changed;
    return linkToApi(clientId);
  };

  return {
    issue: async ({ name, homeUrl, redirectUris }) => {
      if (!allHttps(redirectUris)) return insecure();
      const client = await viaPlugin(() =>
        auth.api.adminCreateOAuthClient({
          body: {
            client_name: name,
            client_uri: homeUrl,
            redirect_uris: redirectUris,
            ...clientDefinition(),
            token_endpoint_auth_method: "client_secret_basic",
            require_pkce: true,
          },
          headers,
        }),
      );
      if (isError(client)) return client;
      if (!client.client_secret) return refused();
      const linked = await linkToApi(client.client_id);
      if (linked) {
        // An unlinked client is no use: take it back, so a retry doesn't leave another beside it.
        const deleted = await viaPlugin(() =>
          auth.api.deleteOAuthClient({ body: { client_id: client.client_id }, headers }),
        ).catch((error: unknown) => refused(error));
        if (isError(deleted)) {
          logError("apps: couldn't delete a client whose link failed", deleted, {
            recordId: client.client_id,
          });
        }
        return linked;
      }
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

/**
 * Validates a registered app's access token through the OAuth plugin, for
 * `appCallerService.verify`: whom it's for, its client and scopes, or null
 * when it's unknown, expired, revoked or doesn't name the API resource.
 */
export const validateAppToken =
  (auth: () => Auth = getAuth): ValidateToken =>
  async (token) => {
    const res = await auth().api.verifyAppToken({ body: { token } });
    return res.active ? { userId: res.userId, clientId: res.clientId, scopes: res.scopes } : null;
  };
