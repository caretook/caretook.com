import type { RegisteredAppSummary } from "@caretook/data";
import type { ApiContext } from "../procedures";

import { appClientIssuer, getAuth } from "@caretook/auth";
import {
  APP_LOGO_MAX_BYTES,
  newError,
  registeredAppAdminsZSchema,
  registeredAppCreateZSchema,
  registeredAppService,
  registeredAppUpdateZSchema,
  staffReasonZSchema,
} from "@caretook/data";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { iso } from "../dto";
import { unwrap } from "../errors";
import { staffProcedure } from "../procedures";

// `admin.app.*`: apps that sign people in with their Caretook account. Every
// staff member who may read apps lists and opens them (`apps.read`); the
// changes need `apps.manage` and a reason, each in the audit log. The app's
// OAuth client is changed through the sign-in server as the staff member
// whose request this is (their session's headers): its secret comes back
// from `create` and `rotateSecret` only, once, and nothing else returns it.

/** The app as staff see it: timestamps in ISO 8601, never a secret or the logo's bytes. */
const toApp = (row: RegisteredAppSummary) => ({
  id: row.id,
  clientId: row.clientId,
  slug: row.slug,
  name: row.name,
  homeUrl: row.homeUrl,
  hasLogo: row.hasLogo,
  logoType: row.logoType,
  termsUrl: row.termsUrl,
  privacyUrl: row.privacyUrl,
  termsVersion: row.termsVersion,
  disabledAt: row.disabledAt ? iso(row.disabledAt) : null,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
});

/**
 * The client issuer acting as the caller: the sign-in server checks their
 * session itself, so a call without the request's headers can't change a
 * client (a 500 saying so: the mount point must pass them, and
 * `requestHeadersOnlyWhereRead` keeps them for `admin.app.*`).
 */
const issuerFor = (context: ApiContext) => {
  if (!context.requestHeaders)
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "admin.app needs the request's headers: the mount point must pass them as requestHeaders",
    });
  return appClientIssuer(getAuth(), context.requestHeaders);
};

const appIdZSchema = z.object({ appId: z.uuid() });
const reasonedZSchema = appIdZSchema.extend({ reason: staffReasonZSchema });

export const appsAdmin = {
  /** Every app, by name. */
  list: staffProcedure("apps.read").handler(async ({ context }) =>
    unwrap(await registeredAppService.list(context)).map(toApp),
  ),

  /** One app, its redirect addresses and its admins. */
  get: staffProcedure("apps.read")
    .input(appIdZSchema)
    .handler(async ({ context, input }) => {
      const res = unwrap(await registeredAppService.get(context, input.appId));
      return { app: toApp(res.app), redirectUris: res.redirectUris, admins: res.admins };
    }),

  /** Register an app and its client: the client's secret is in this answer only. */
  create: staffProcedure("apps.manage")
    .input(registeredAppCreateZSchema)
    .handler(async ({ context, input }) => {
      const res = unwrap(await registeredAppService.create(context, input, issuerFor(context)));
      return { app: toApp(res.app), redirectUris: res.redirectUris, clientSecret: res.clientSecret };
    }),

  /** Change an app's name, addresses, redirects or terms version (raising it asks everyone again). */
  update: staffProcedure("apps.manage")
    .input(registeredAppUpdateZSchema.extend(appIdZSchema.shape))
    .handler(async ({ context, input: { appId, ...change } }) => {
      const res = unwrap(await registeredAppService.update(context, appId, change, issuerFor(context)));
      return { app: toApp(res.app), redirectUris: res.redirectUris };
    }),

  /** Set the app's logo (a PNG, JPEG or WebP file of at most 256 KB), or remove it with `logo` null. */
  setLogo: staffProcedure("apps.manage")
    .input(reasonedZSchema.extend({ logo: z.instanceof(Blob).nullable() }))
    .handler(async ({ context, input: { appId, logo, reason } }) => {
      // Refused before the bytes are read.
      if (logo && logo.size > APP_LOGO_MAX_BYTES) unwrap(newError({ code: "registeredAppService:logoSize" }));
      const bytes = logo ? new Uint8Array(await logo.arrayBuffer()) : null;
      const res = unwrap(
        await registeredAppService.setLogo(context, appId, { logo: bytes, type: logo?.type ?? null, reason }),
      );
      return toApp(res);
    }),

  /** A new secret for the app's client (the old one stops working): in this answer only. */
  rotateSecret: staffProcedure("apps.manage")
    .input(reasonedZSchema)
    .handler(async ({ context, input: { appId, reason } }) =>
      unwrap(await registeredAppService.rotateSecret(context, appId, { reason }, issuerFor(context))),
    ),

  /** Turn the app off: its sign-ins stop and its tokens end. */
  disable: staffProcedure("apps.manage")
    .input(reasonedZSchema)
    .handler(async ({ context, input: { appId, reason } }) =>
      toApp(unwrap(await registeredAppService.disable(context, appId, { reason }, issuerFor(context)))),
    ),

  /** Turn the app back on. */
  enable: staffProcedure("apps.manage")
    .input(reasonedZSchema)
    .handler(async ({ context, input: { appId, reason } }) =>
      toApp(unwrap(await registeredAppService.enable(context, appId, { reason }, issuerFor(context)))),
    ),

  /** The app's admins, the whole list by account email; an unknown email refuses the list. */
  setAdmins: staffProcedure("apps.manage")
    .input(registeredAppAdminsZSchema.extend(appIdZSchema.shape))
    .handler(async ({ context, input: { appId, ...admins } }) =>
      unwrap(await registeredAppService.setAdmins(context, appId, admins)),
    ),
};
