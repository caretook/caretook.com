import type { ReactNode } from "react";

import { House } from "lucide-react";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { ComboBox } from "./combobox";
import { DayField } from "./date";
import {
  AddRow,
  ChoiceDialog,
  ConfirmDialog,
  FormRow,
  HelpButton,
  HelpPanel,
  IconChip,
  IconSelect,
  LoadingMark,
  Logo,
  Sheet,
  SwatchGroup,
  useHelp,
} from "./index";
import { Tooltip } from "./tooltip";

// Another app restyles a part from outside, through `className`: a part that
// drops the class leaves that app copying it. Its name and role stay the kit's.

const MINE = "restyled-outside";
const mine = () => [...document.querySelectorAll<HTMLElement>(`.${MINE}`)];
const nothing = () => {};

function HelpHere() {
  const help = useHelp();
  return (
    <>
      <HelpButton label="About rows" help={help} />
      <HelpPanel help={help} title="Rows" className={MINE}>
        Text
      </HelpPanel>
    </>
  );
}

const PARTS: [name: string, part: ReactNode][] = [
  ["AddRow", <AddRow key="" ruled className={MINE} children="Add" />],
  ["FormRow", <FormRow key="" title="Tags" className={MINE} />],
  ["IconChip", <IconChip key="" icon={House} className={MINE} />],
  ["Logo", <Logo key="" mark={() => null} name="Fictional" className={MINE} />],
  ["LoadingMark", <LoadingMark key="" mark={null} message="Loading" className={MINE} />],
  ["SwatchGroup", <SwatchGroup key="" label="Color" className={MINE} children="None" />],
  ["DayField", <DayField key="" label="Day" name="day" className={MINE} />],
  [
    "IconSelect",
    <IconSelect
      key=""
      name="kind"
      label="Kind"
      options={[]}
      value=""
      onChange={nothing}
      placeholder="Choose"
      className={MINE}
    />,
  ],
  [
    "ComboBox",
    <ComboBox
      key=""
      label="Name"
      options={[]}
      inputValue=""
      onInputChange={nothing}
      onSelect={nothing}
      className={MINE}
    />,
  ],
  [
    "HelpButton",
    <HelpButton key="" label="Help" help={{ open: false, toggle: nothing, id: "help" }} className={MINE} />,
  ],
];

test("each part on the page takes a class from outside, once", async () => {
  await renderInRouter(
    PARTS.map(([name, part]) => (
      <div key={name} data-part={name}>
        {part}
      </div>
    )),
  );
  expect(mine().map((el) => el.closest<HTMLElement>("[data-part]")?.dataset.part)).toEqual(
    PARTS.map(([name]) => name),
  );
});

const OVERLAYS: [name: string, title: string, overlay: ReactNode][] = [
  [
    "ConfirmDialog",
    "Delete it?",
    <ConfirmDialog
      key=""
      open
      title="Delete it?"
      confirmLabel="Delete"
      onConfirm={nothing}
      onClose={nothing}
      className={MINE}
    />,
  ],
  [
    "ChoiceDialog",
    "Which ones?",
    <ChoiceDialog
      key=""
      open
      title="Which ones?"
      message="Pick."
      choices={[]}
      cancelLabel="Cancel"
      onChoose={nothing}
      onClose={nothing}
      className={MINE}
    />,
  ],
  [
    "Sheet",
    "Edit",
    <Sheet key="" isOpen onOpenChange={nothing} title="Edit" className={MINE}>
      Form
    </Sheet>,
  ],
];

test.each(OVERLAYS)(
  "%s takes it on its panel, still a dialog named by its title",
  async (_, title, overlay) => {
    await renderInRouter(overlay);
    await expect.element(page.getByRole("dialog", { name: title })).toBeVisible();
    expect(mine().map((el) => el.querySelector("h2")?.textContent)).toEqual([title]);
  },
);

test("a page's help and a hint take it too", async () => {
  await renderInRouter(
    <>
      <HelpHere />
      <Tooltip content="A hint" className={MINE}>
        <button type="button">Hinted</button>
      </Tooltip>
    </>,
  );
  await userEvent.click(page.getByRole("button", { name: "About rows" }));
  await expect.element(page.getByRole("dialog", { name: "Rows" })).toBeVisible();
  expect(mine().map((el) => el.querySelector("h2")?.textContent)).toEqual(["Rows"]);
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await userEvent.hover(page.getByRole("button", { name: "Hinted" }));
  await expect.element(page.getByRole("tooltip")).toHaveClass(MINE);
});
