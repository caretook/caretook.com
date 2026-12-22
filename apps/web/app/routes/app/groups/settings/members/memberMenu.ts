import { page, userEvent } from "vitest/browser";

// Driving the Members page in component tests: a row's menu, and the sheet its Edit opens.

/** A member's menu button. */
export const menuOf = (name: string | null) =>
  page.getByRole("button", { name: `Actions for ${name}`, exact: true });

/** Open `name`'s menu and choose Edit, Remove or Leave. */
export const chooseFor = async (name: string | null, item: "Edit" | "Remove" | "Leave") => {
  await userEvent.click(menuOf(name));
  await userEvent.click(page.getByRole("menuitem", { name: item, exact: true }));
};

export const memberSheet = () => page.getByRole("dialog");
export const roleField = () => memberSheet().getByRole("combobox", { name: "Role" });
export const saveMember = () =>
  userEvent.click(memberSheet().getByRole("button", { name: "Save", exact: true }));

/** Open `name`'s sheet, choose `role` and Save. */
export const changeRole = async (name: string, role: string) => {
  await chooseFor(name, "Edit");
  await userEvent.selectOptions(roleField(), role);
  await saveMember();
};
