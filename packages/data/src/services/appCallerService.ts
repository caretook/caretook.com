import type { AuthUser } from "../permissions";
import type { ValidateToken } from "./connectorGrantService";

import { SYSTEM_USER } from "../constants";
import { isError, newError } from "../errors";
import { userModel } from "../models";
import * as registeredAppService from "./registeredAppService";

// Who is calling the apps' API: a registered app, for a person, with an
// access token the OAuth plugin (packages/auth) issued for the API resource.
// Checked on every call, so turning the app off or disabling the account
// stops its tokens at once.

/** A verified call: the app, the person as a plain member, and the token's scopes. */
export type AppCaller = {
  app: { id: string; slug: string; name: string };
  /** The person, as a plain member: staff powers never reach an app. */
  authUser: AuthUser;
  scopes: readonly string[];
};

/**
 * The only way into the apps' API. Validates `accessToken` through the
 * plugin (`validate`: it names the API resource, and is active), then checks
 * that its client is a registered app that's on and its account is enabled.
 * Anything else, an assistant's token included, is `invalidToken`.
 */
export const verify = async (accessToken: string, validate: ValidateToken) => {
  const refused = () => newError({ code: "appCallerService:invalidToken" });
  const token = await validate(accessToken);
  if (!token) return refused();
  const app = await registeredAppService.byClientId(token.clientId);
  if (isError(app)) return app;
  if (!app?.enabled) return refused();

  const user = await userModel.getWholeById(token.userId, { authUser: SYSTEM_USER });
  if (isError(user)) return user;
  if (!user || user.disabledAt) return refused();

  return {
    app: { id: app.id, slug: app.slug, name: app.name },
    authUser: { id: user.id, roleNames: ["member"], twoFactorEnabled: user.twoFactorEnabled },
    scopes: token.scopes,
  } satisfies AppCaller;
};
