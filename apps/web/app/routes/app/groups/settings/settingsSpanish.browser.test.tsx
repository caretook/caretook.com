import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, expect, test } from "vitest";
import { applyLanguage } from "~/lib/i18n/language";
import * as details from "./details/route";
import * as settingsLayout from "./layout/route";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";

// Group settings Details in Spanish: the page's title and tab title, the list beside it, each card's words,
// and the sentence with a link in it.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/details`, module: details }] },
];
const DETAILS = `/app/groups/${TEST_GROUP.id}/settings/details`;

const ONLINE = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
};

afterEach(() => applyLanguage("en"));

test("Details, its title and the list beside it are in Spanish", async () => {
  await applyLanguage("es");
  await renderWithDevice({ route: ROUTES, url: DETAILS, role: "owner", api: ONLINE });
  const heading = await found(() => document.querySelector("main h1"));
  expect(heading.textContent).toBe("Detalles");
  expect(details.meta()[0]?.title).toBe("Detalles · Configuración del grupo · Caretook");

  const note = await found(() => document.querySelector("[data-profile-note]"));
  expect(note.querySelector("a")?.textContent).toMatch(/^el perfil de /);
  expect(document.querySelector("[data-section=easy-tiles]")?.textContent).toContain(
    "Mosaicos del modo fácil",
  );
  expect(document.querySelector("[data-section=delete-group]")?.textContent).toContain(
    "Eliminar el grupo de cuidado",
  );
  expect(document.querySelector("nav")?.textContent).toContain("Acciones recientes");
});
