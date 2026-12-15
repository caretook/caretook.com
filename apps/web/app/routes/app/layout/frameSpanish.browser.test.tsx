import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import { unsavedSentence } from "~/lib/app-shell/unsavedChanges";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { signOutWarning } from "./useSignOut";

// The app frame in Spanish: what it names its controls, and that its longer words fit the header.

const NAMES = ["Cronología", "Planificador", "Medicamentos", "Profesionales"];
const open = (width: number) =>
  renderWithDevice({ route: PROBE, url: `/app/groups/${TEST_GROUP.id}/timeline`, frame: true, width });
const account = () => page.getByRole("button", { name: `Menú de la cuenta de ${TEST_USER.name}` });

describe("the frame in Spanish", () => {
  test("names its navigation, search and menus, and follows a switch back to English", async () => {
    await applyLanguage("es");
    await open(420);
    const nav = page.getByRole("navigation", { name: "Secciones del grupo" });
    for (const name of NAMES) await expect.element(nav.getByRole("link", { name })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Buscar en este grupo de cuidado" }))
      .toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: /cambiar de grupo de cuidado$/ }));
    await expect
      .element(page.getByRole("menuitem", { name: `Perfil de ${TEST_RECIPIENT.preferredName}` }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(account());
    await expect.element(page.getByRole("menuitem", { name: "Cerrar sesión" })).toBeVisible();
    await expect.element(page.getByRole("menuitemradio", { name: "Oscuro" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await applyLanguage("en");
    await expect.element(page.getByRole("navigation", { name: "Group sections" })).toBeInTheDocument();
  });

  // The narrowest width with the sections in the header, and a wide one.
  for (const width of [640, 1280])
    test(`at ${width} the sections stay on screen, clear of both menus`, async () => {
      await applyLanguage("es");
      await open(width);
      await expect.element(account()).toBeVisible();
      const links = [...document.querySelectorAll('[data-region="sections"] a')];
      expect(links.map((a) => a.textContent?.trim())).toEqual(NAMES);
      const group = page
        .getByRole("button", { name: /cambiar de grupo de cuidado$/ })
        .element()
        .getBoundingClientRect();
      const user = account().element().getBoundingClientRect();
      for (const link of links) {
        const { left, right } = link.getBoundingClientRect();
        expect(left).toBeGreaterThanOrEqual(group.right);
        expect(right).toBeLessThanOrEqual(user.left);
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    });
});

test("the frame's sentences are Spanish, counts and the server's reasons included", async () => {
  await applyLanguage("es");
  expect(signOutWarning(1).title).toBe("1 cambio no llegó al servidor");
  expect(signOutWarning(2).message).toBe("¿Cerrar sesión y perderlos?");
  expect(timelineWelcome({ role: "easy_viewer", setsUp: false })).toContain("marcar las tareas");
  expect(
    unsavedSentence({ table: "tag", op: "DELETE", code: "tagService:notFound", issues: [], label: "Sueño" }),
  ).toBe("La eliminación de la etiqueta “Sueño” no se guardó: ya no existe");
});
