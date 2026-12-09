import type { DeviceRoute } from "../../../../../../test/device";

import { roleDescription } from "@caretook/data/labels/roles";
import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { applyLanguage } from "~/lib/i18n/language";
import * as groupSettingsLayout from "../layout/route";
import * as members from "./route";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";

// The Members page in Spanish: its title, each role's name on the cards and in the picker, the invite's
// language (the inviter's), and what each role does in the guide, which comes from the role labels, not
// the page's own words.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: groupSettingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;
const SAM = fx.person({ id: "3b6f0d2a-9c41-4e7a-b5d8-1f2e3a4b5c03", name: "Sam Okafor", role: "viewer" });

const ONLINE = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "joinRequest.list": () => [],
  "me.contact": () => ({ phones: [], contactEmail: null, address: null }),
};

afterEach(() => applyLanguage("en"));

test("the title, the roles on the cards, the invite's language and the role guide are in Spanish", async () => {
  await applyLanguage("es");
  await renderWithDevice({ route: ROUTES, url: MEMBERS, role: "owner", fixtures: [SAM], api: ONLINE });
  const heading = await found(() => document.querySelector("main h1"));
  expect(heading.textContent).toBe("Miembros");

  const card = await found(() => document.querySelector<HTMLElement>(`main li[data-member="${SAM.id}"]`));
  const options = [...card.querySelectorAll("option")].map((option) => option.textContent);
  expect(options).toContain("Propietario");
  expect(options).not.toContain("Owner");

  // The invite's language starts as the inviter's own.
  (await found(() => document.querySelector<HTMLButtonElement>("[data-invite-controls] button"))).click();
  const spanish = await found(() =>
    document.querySelector<HTMLInputElement>('[data-invite-language] input[value="es"]'),
  );
  expect(spanish.checked).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => document.querySelector("[data-invite-sheet]")).toBeNull();

  (await found(() => document.querySelector<HTMLElement>("[data-role-help]"))).click();
  const owner = await found(() => document.querySelector("[data-role-guide-role=owner]"));
  expect(owner.textContent).toContain("Propietario");
  expect(owner.textContent).not.toContain(roleDescription.owner);
  expect(owner.textContent).toContain("Ve:");
});
