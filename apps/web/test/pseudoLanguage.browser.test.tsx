import type { DeviceRoute } from "./device";
import type { Fixtures } from "./fixtures";

import { afterEach, beforeEach, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { createRoutesStub } from "react-router";
import * as settingsIndex from "~/routes/app/settings/index/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import * as signIn from "~/routes/sign-in";
import {
  LIST,
  MEDICATION_ROUTES,
  world as medicationWorld,
} from "~/routes/app/groups/medications/medicationWorld";
import { openTimeline, world as timelineWorld } from "~/routes/app/groups/timeline/timelineWorld";
import { renderWithDevice } from "./device";
import { found } from "./found";
import { enterPseudoLanguage, intlWords, plainEnglish, UNTRANSLATED, userData } from "./pseudoLanguage";

// Four screens in the pseudo-language (test/pseudoLanguage.ts): the timeline in its frame, the medications list,
// Settings and sign-in. Every word on them comes from a catalog, the user's own data or `Intl`; a plain English
// word is text no language can translate.

let leave = () => {};
beforeEach(() => {
  leave = enterPseudoLanguage();
});
afterEach(() => leave());

const ALLOWED = new Set([...intlWords("en-US"), ...UNTRANSLATED]);

/**
 * The signed-out pages' site header is the marketing frame's: its words are its own content modules'
 * (`routes/marketing/layout/content.es.ts` in Spanish), not a catalog's.
 */
const SITE_HEADER = "[data-site-header]";

const expectNoPlainEnglish = (fixtures: Fixtures) =>
  expect(
    plainEnglish(document.body, { data: userData(fixtures), allowed: ALLOWED, skip: SITE_HEADER }).map(
      ({ where, text }) => `${where} ${text}`,
    ),
  ).toEqual([]);

test("the timeline, in its frame", async () => {
  const fixtures = timelineWorld();
  await openTimeline({ fixtures, frame: true });
  await found(() => document.querySelector("ol > li"));
  expectNoPlainEnglish(fixtures);
});

test("the medications list", async () => {
  const fixtures = medicationWorld();
  await renderWithDevice({ route: MEDICATION_ROUTES, url: LIST, fixtures, role: "caretaker" });
  await found(() => document.querySelector("main ul li"));
  expectNoPlainEnglish(fixtures);
});

const SETTINGS: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings", id: "settings-index", module: settingsIndex }],
  },
];

test("Settings", async () => {
  await renderWithDevice({ route: SETTINGS, url: "/app/settings" });
  await found(() => document.querySelector("main a"));
  expectNoPlainEnglish([]);
});

test("sign-in", async () => {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) =>
    new URL(new Request(input, init).url).pathname === "/api/auth/get-session"
      ? Promise.resolve(Response.json(null))
      : realFetch(input, init);
  try {
    const Stub = createRoutesStub([
      {
        path: "/sign-in",
        loader: signIn.clientLoader as never,
        action: signIn.clientAction as never,
        Component: signIn.default as never,
      },
    ]);
    await render(<Stub initialEntries={["/sign-in"]} />);
    await found(() => document.querySelector("form button[type=submit]"));
    expectNoPlainEnglish([]);
  } finally {
    window.fetch = realFetch;
  }
});
