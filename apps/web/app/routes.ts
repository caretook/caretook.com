import { type RouteConfig, index, layout, prefix, route } from "@react-router/dev/routes";

import { isNative } from "../build-target";
import { accountRoutes } from "./routes/accounts/routes";
import { adminRoutes } from "./routes/admin/routes";
import { bookletRoutes } from "./routes/app/groups/booklet/routes";
import { entryRoutes } from "./routes/app/groups/entry/routes";
import { jotRoutes } from "./routes/app/groups/jot/routes";
import { labResultRoutes } from "./routes/app/groups/lab-results/routes";
import { medicationRoutes } from "./routes/app/groups/medications/routes";
import { newGroupRoutes } from "./routes/app/groups/new/routes";
import { periodRoutes } from "./routes/app/groups/periods/routes";
import { profileRoutes } from "./routes/app/groups/profile/routes";
import { providerRoutes } from "./routes/app/groups/providers/routes";
import { reminderRoutes } from "./routes/app/groups/reminders/routes";
import { searchRoutes } from "./routes/app/groups/search/routes";
import { setupRoutes } from "./routes/app/groups/setup/routes";
import { groupSettingsRoutes } from "./routes/app/groups/settings/routes";
import { todoRoutes } from "./routes/app/groups/todos/routes";
import { timelineRoutes } from "./routes/app/groups/timeline/routes";
import { welcomeRoutes } from "./routes/app/groups/welcome/routes";
import { plannerRoutes } from "./routes/app/groups/planner/routes";
import { googleCalendarRoutes } from "./routes/api/google/routes";
import { accountSettingsRoutes } from "./routes/app/settings/routes";
import { connectorRoutes } from "./routes/connectors/routes";
import { devUiRoutes, notificationRoutes } from "./routes/dev/routes";
import { marketingRoutes } from "./routes/marketing/routes";

// The frame: the `/app` layout, the group layout, the account pages and the
// web/native split. Each area lists its own routes in a `routes.ts` beside its
// route folders and they're spread in here.
//
// Shared app screens: client-only data (local DB + oRPC). Present in both targets.
// Each route module is `route.tsx` in its own folder, beside the files only it uses.
// Nested where the UI is nested: the group route loads the group once for every
// screen inside it. Later group sections (Medications, Providers…) are new
// children of `groups/:groupId`, their pieces appended at the end of its list.
const appRoutes = [
  ...prefix("app", [
    layout("routes/app/layout/route.tsx", { id: "app" }, [
      index("routes/app/home/route.tsx"),
      ...accountSettingsRoutes,
      route("groups/:groupId", "routes/app/groups/layout/route.tsx", { id: "group" }, [
        index("routes/app/groups/index/route.tsx"),
        ...timelineRoutes,
        ...entryRoutes,
        ...groupSettingsRoutes,
        ...providerRoutes,
        ...medicationRoutes,
        ...plannerRoutes,
        ...profileRoutes,
        ...searchRoutes,
        ...periodRoutes,
        ...todoRoutes,
        ...setupRoutes,
        ...bookletRoutes,
        ...jotRoutes,
        ...welcomeRoutes,
        ...labResultRoutes,
        ...reminderRoutes,
      ]),
      ...newGroupRoutes,
    ]),
  ]),
  route("sign-in", "routes/sign-in.tsx"),
  route("sign-out", "routes/sign-out.tsx"),
  // Signed-out account pages, reached from emailed links and from sign-in.
  route("reset-password", "routes/account/reset-password/route.tsx"),
  route("verify-email", "routes/account/verify-email/route.tsx"),
  // An emailed invite's link: sign up or sign in, agree, join (or decline).
  route("invite/:token", "routes/account/invite/route.tsx"),
  // A staff access code's link (or QR): an account and a new care group.
  route("join/:code", "routes/account/join/route.tsx"),
  // The page that asks for the code and opens it.
  route("join", "routes/account/join/code/route.tsx"),
  // Caretook's terms, before anything else, for an account made through an app that owes them.
  route("agree", "routes/account/agree/route.tsx"),
  // The passkey offer after a sign-in without one (B-3117).
  route("passkey-offer", "routes/account/passkey-offer/route.tsx"),
];

// Web-only: marketing, auth callbacks, anything needing server loaders.
const webRoutes = [
  ...marketingRoutes,
  route("api/auth/*", "routes/api/auth.ts"),
  // The sign-in email's link: a button, so a link preview can't use it up (B-3109).
  // The app has a page of its own at the same path (`nativeLinkRoutes`): this one's form needs the site's cookies.
  route("sign-in-link", "routes/account/sign-in-link/route.tsx"),
  // The same page where the app doesn't open it, for a sign-in headed where the app has no page (`signInLinkPath`).
  route("sign-in-link/web", "routes/account/sign-in-link/route.tsx", { id: "sign-in-link-web" }),
  // The app's passkey sign-in, in the phone's browser on this origin: web only,
  // as the app's own origin can't use passkeys.
  route("native/passkey", "routes/account/native-passkey/route.tsx"),
  route("native/return", "routes/account/native-return/route.tsx"),
  // The phones' files for opening our links in the app (routes/web/wellKnown.ts).
  route(".well-known/apple-app-site-association", "routes/web/apple-app-site-association.ts"),
  route(".well-known/assetlinks.json", "routes/web/assetlinks.ts"),
  // "Get the app": a phone to its store, anything else to the site's home (routes/web/get.ts).
  route("get", "routes/web/get.ts"),
  route("rpc/*", "routes/rpc.ts"),
  route("api/v1/*", "routes/apps/v1/route.ts"),
  ...notificationRoutes,
  ...adminRoutes,
  ...accountRoutes,
  ...connectorRoutes,
  ...googleCalendarRoutes,
  ...devUiRoutes,
];

// Native-only: the bundled app has no marketing site, so "/" goes straight to /app.
const nativeRoutes = [index("routes/native-index.tsx")];

// The sign-in email's link in the app: the website's page at this path sends a form the app can't.
const nativeLinkRoutes = [route("sign-in-link", "routes/account/sign-in-link/app/route.tsx")];

// A check build (scripts/build/native.mjs --label-check) opens on the scan's own check; no other build has it.
const checkRoutes = [index("routes/dev/scan-check/route.tsx")];

// The web-only routes sit in a pathless layout whose middleware adds the
// security headers to resource routes (routes/web/route.ts; documents get them
// in entry.server.tsx).
export const composeRoutes = (native: boolean, labelCheck = false) =>
  [
    ...(native
      ? [...(labelCheck ? checkRoutes : nativeRoutes), ...nativeLinkRoutes]
      : [layout("routes/web/route.ts", { id: "web" }, webRoutes)]),
    ...appRoutes,
  ] satisfies RouteConfig;

export default composeRoutes(isNative, process.env.LABEL_CHECK === "1");
