import type { DeviceRoute } from "../../../../../test/device";

import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { applyLanguage } from "~/lib/i18n/language";
import * as settingsLayout from "../layout/route";
import * as accountTabs from "../accountTabs/route";
import * as data from "../data/route";
import * as signIn from "../sign-in/route";
import * as account from "./route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";

// The account page's words in Spanish (user story 19): its cards, the typed
// confirm that deletes the account with its warning, and the changes waiting
// to send, counted.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [
      {
        path: "/app/settings",
        id: "account-tabs",
        module: accountTabs,
        children: [
          { path: "/app/settings/account", module: account },
          { path: "/app/settings/sign-in", module: signIn },
          { path: "/app/settings/data", module: data },
        ],
      },
    ],
  },
];

const open = async (tab: "account" | "sign-in" | "data", waiting = 0) => {
  const api = apiCalls().record({
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "account.deleteBlockers": () => [],
  });
  const device = await renderWithDevice({ route: ROUTES, url: `/app/settings/${tab}`, api, connected: true });
  for (let i = 0; i < waiting; i++)
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
      [crypto.randomUUID(), TEST_GROUP.id, TEST_RECIPIENT.id, `Fictional note ${i}`],
    );
  await device.settle();
};

beforeEach(async () => {
  await applyLanguage("es");
});

describe("the account page, in Spanish", () => {
  test("its tabs, their cards, labels and buttons are in Spanish", async () => {
    await open("account");
    await expect.element(page.getByRole("heading", { name: "Cuenta" })).toBeVisible();
    const cards = async (...names: string[]) => {
      for (const name of names) await expect.element(page.getByRole("region", { name })).toBeVisible();
    };
    await cards("Avatar", "Nombre", "Correo electrónico");
    await expect.element(page.getByLabelText(/^Tu nombre/)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    await expect.element(page.getByRole("radio", { name: "Musgo" })).toBeVisible();

    await userEvent.click(page.getByRole("link", { name: "Acceso", exact: true }));
    await cards("Contraseña", "Verificación en dos pasos");
    await expect.element(page.getByLabelText(/^Contraseña actual/)).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Restablécela por correo" })).toBeVisible();

    await userEvent.click(page.getByRole("link", { name: "Datos", exact: true }));
    await cards("Descargar mis datos", "Aviso legal", "Eliminar mi cuenta");
  });

  test("the delete confirm shows the warning, the unsent changes counted, and asks for the email", async () => {
    await open("data", 2);
    const card = page.getByRole("region", { name: "Eliminar mi cuenta" });
    await expect.element(card.getByText(/Esto no se puede deshacer/).first()).toBeVisible();
    const remove = card.getByRole("button", { name: "Eliminar cuenta" }).first();
    await expect.element(remove).toBeVisible();
    await userEvent.click(remove);
    const dialog = card.getByRole("dialog");
    await expect.element(dialog.getByRole("heading", { name: "¿Eliminar tu cuenta?" })).toBeVisible();
    await expect.element(dialog.getByText(/Esto no se puede deshacer/)).toBeVisible();
    await expect
      .element(dialog.getByText("2 cambios de este dispositivo no han llegado al servidor y se perderán."))
      .toBeVisible();
    await expect.element(dialog.getByLabelText(`Escribe ${TEST_USER.email} para confirmar`)).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: "Eliminar cuenta" })).toBeDisabled();
  });
});
