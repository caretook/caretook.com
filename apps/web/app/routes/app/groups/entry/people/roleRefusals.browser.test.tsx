import type { ActionResult } from "~/lib/core/api";

import { GROUP_ROLE_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Field, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { applyLanguage } from "~/lib/i18n/language";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { addGroupRole, renameGroupRole } from "~/lib/timeline/groupRoles.sync";
import { renderWithDevice } from "../../../../../../test/device";
import { groupRole } from "../../../../../../test/fixtures";

// A role's name refused by the device's own writes (a rename, an add), on a
// form in the kit's Field and Message, read in the reader's language. Every
// name is made up.

const INTERPRETER = groupRole("Interpreter");
const SITTER = groupRole("Night sitter");

/** Renames Interpreter, or adds a role, to what's typed; a refusal shows on the field and below. */
function RoleForm({ write }: { write: "rename" | "add" }) {
  const group = useGroup();
  const words = useWords();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    const db = getSync();
    const res: ActionResult =
      write === "rename"
        ? await renameGroupRole(db, group, INTERPRETER.id, name, (role) => roleText(role, undefined, words))
        : await addGroupRole(db, { groupId: group.id, name });
    setError(res.ok ? undefined : res.error);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Field label="Name" kind="input" error={error}>
        {(control) => <input {...control} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <button type="submit">Save</button>
      {error && <Message tone="error">{error}</Message>}
    </form>
  );
}

const open = (write: "rename" | "add") =>
  renderWithDevice({ element: <RoleForm write={write} />, fixtures: [INTERPRETER, SITTER] });

const field = () => page.getByRole("textbox", { name: "Name" });
const refused = async (name: string, says: string) => {
  await userEvent.fill(field(), name);
  await userEvent.click(page.getByRole("button", { name: "Save" }));
  await expect.element(field()).toHaveAccessibleDescription(says);
  await expect.element(page.getByRole("alert")).toHaveTextContent(says);
};
const queuedRoles = async (device: Awaited<ReturnType<typeof open>>) =>
  (await device.queued()).filter((one) => one.type === "group_role");

describe("a rename refused", () => {
  test("in Spanish, a built-in's name and a name the group has read in Spanish", async () => {
    await applyLanguage("es");
    const device = await open("rename");
    // Driver, as a Spanish reader names it.
    await refused("conduce", "Ese es el nombre de un rol incorporado.");
    await refused("NIGHT  sitter", "El grupo ya tiene un rol con ese nombre.");
    await refused("   ", "Ponle un nombre al rol.");
    await refused(
      "x".repeat(GROUP_ROLE_LIMITS.name + 1),
      `El nombre de un rol tiene como máximo ${GROUP_ROLE_LIMITS.name} caracteres.`,
    );
    expect(await queuedRoles(device)).toEqual([]);
  });

  test("in English, as before", async () => {
    const device = await open("rename");
    await refused("Driver", "That's the name of a built-in role.");
    await refused("night sitter", "The group already has a role with that name.");
    await refused("", "Give the role a name.");
    await refused(
      "x".repeat(GROUP_ROLE_LIMITS.name + 1),
      `A role's name is at most ${GROUP_ROLE_LIMITS.name} characters.`,
    );
    expect(await queuedRoles(device)).toEqual([]);
  });
});

describe("an add refused", () => {
  test("a blank or too long name, in Spanish", async () => {
    await applyLanguage("es");
    const device = await open("add");
    await refused("   ", "El nombre del papel no es válido");
    await refused("x".repeat(GROUP_ROLE_LIMITS.name + 1), "El nombre del papel no es válido");
    expect(await queuedRoles(device)).toEqual([]);
  });

  test("a blank or too long name, in English", async () => {
    const device = await open("add");
    await refused("   ", "The role's name is invalid");
    await refused("x".repeat(GROUP_ROLE_LIMITS.name + 1), "The role's name is invalid");
    expect(await queuedRoles(device)).toEqual([]);
  });
});
