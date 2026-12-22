import { type RouteConfigEntry, index, layout, route } from "@react-router/dev/routes";

// The account's settings: the list and its subpages (a child of the `/app` layout).
export const accountSettingsRoutes: RouteConfigEntry[] = [
  route("settings", "routes/app/settings/layout/route.tsx", [
    index("routes/app/settings/index/route.tsx"),
    // Account's tabs, under one heading.
    layout("routes/app/settings/accountTabs/route.tsx", [
      route("account", "routes/app/settings/account/route.tsx"),
      route("contact", "routes/app/settings/contact/route.tsx"),
      route("sign-in", "routes/app/settings/sign-in/route.tsx"),
      route("data", "routes/app/settings/data/route.tsx"),
    ]),
    route("display", "routes/app/settings/display/route.tsx"),
    // Display's cards had pages of their own: old links go on to it.
    route("units", "routes/app/settings/units/route.tsx"),
    route("language", "routes/app/settings/language/route.tsx"),
    route("timeline", "routes/app/settings/timeline/route.tsx"),
    route("devices", "routes/app/settings/devices/route.tsx"),
    route("not-saved", "routes/app/settings/not-saved/route.tsx"),
    route("flags", "routes/app/settings/flags/route.tsx"),
  ]),
];
