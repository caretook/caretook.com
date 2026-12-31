import { useState } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { ComboBox } from "./combobox";
import { Button, closeTopLayer, ConfirmDialog, Menu, Sheet } from "./index";

// The phone's Back closes one layer a press, whichever kind is on top. Each test stacks two, as a
// closer that reached the one under it would lose what is in it.

const onSheet = vi.fn();
const onAnswer = vi.fn();
beforeEach(() => {
  onSheet.mockClear();
  onAnswer.mockClear();
});

function Stack({ busy = false, guard = false }: { busy?: boolean; guard?: boolean }) {
  const [open, setOpen] = useState(true);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  return (
    <Sheet
      isOpen={open}
      title="Edit"
      guardChanges={guard}
      onOpenChange={(next) => {
        onSheet(next);
        setOpen(next);
      }}
    >
      <form>
        <label>
          Name <input name="name" defaultValue="Rosa" />
        </label>
      </form>
      <ComboBox
        label="Provider"
        options={[{ id: "a", label: "Dr. Fig" }]}
        inputValue={text}
        onInputChange={setText}
        onSelect={() => {}}
      />
      <Menu label="More" items={[{ id: "x", label: "Copy", onAction: () => {} }]}>
        More
      </Menu>
      <Button onClick={() => setAsking(true)}>Delete</Button>
      <ConfirmDialog
        open={asking}
        busy={busy}
        title="Delete it?"
        confirmLabel="Yes, delete"
        onConfirm={() => void onAnswer("yes")}
        onClose={() => {
          onAnswer("no");
          setAsking(false);
        }}
      />
    </Sheet>
  );
}

const sheet = () => page.getByRole("dialog", { name: "Edit" });

test("with nothing open the press isn't taken", async () => {
  await renderInRouter(<p>A page</p>);
  expect(closeTopLayer()).toBe(false);
});

test("a menu over a sheet closes alone, then the sheet", async () => {
  await renderInRouter(<Stack />);
  await sheet().getByRole("button", { name: "More" }).click();
  await expect.element(page.getByRole("menu")).toBeVisible();
  expect(closeTopLayer()).toBe(true);
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  expect(onSheet).not.toHaveBeenCalled();
  expect(closeTopLayer()).toBe(true);
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(onSheet).toHaveBeenCalledExactlyOnceWith(false);
});

test("an open list over a sheet closes alone", async () => {
  await renderInRouter(<Stack />);
  await sheet().getByRole("combobox", { name: "Provider" }).click();
  await expect.element(page.getByRole("option", { name: "Dr. Fig" })).toBeVisible();
  expect(closeTopLayer()).toBe(true);
  await expect.element(page.getByRole("option", { name: "Dr. Fig" })).not.toBeInTheDocument();
  expect(onSheet).not.toHaveBeenCalled();
});

test("a question over a sheet closes unanswered, and the sheet stays", async () => {
  await renderInRouter(<Stack />);
  await sheet().getByRole("button", { name: "Delete" }).click();
  await expect.element(page.getByRole("dialog", { name: "Delete it?" })).toBeVisible();
  expect(closeTopLayer()).toBe(true);
  await expect.element(page.getByRole("dialog", { name: "Delete it?" })).not.toBeInTheDocument();
  expect(onAnswer.mock.calls).toEqual([["no"]]);
  expect(onSheet).not.toHaveBeenCalled();
});

test("a question whose action is running takes the press and stays", async () => {
  await renderInRouter(<Stack busy />);
  await sheet().getByRole("button", { name: "Delete" }).click();
  const question = page.getByRole("dialog", { name: "Delete it?" });
  await expect.element(question).toBeVisible();
  expect(closeTopLayer()).toBe(true);
  await expect.element(question).toBeVisible();
  expect(onAnswer).not.toHaveBeenCalled();
});

test("a changed sheet asks first, and a second press keeps editing", async () => {
  await renderInRouter(<Stack guard />);
  await userEvent.fill(sheet().getByRole("textbox", { name: "Name" }), "Rosalind");
  expect(closeTopLayer()).toBe(true);
  const question = page.getByRole("dialog", { name: "Discard changes?" });
  await expect.element(question).toBeVisible();
  expect(closeTopLayer()).toBe(true);
  await expect.element(question).not.toBeInTheDocument();
  await expect.element(sheet().getByRole("textbox", { name: "Name" })).toHaveValue("Rosalind");
  expect(onSheet).not.toHaveBeenCalled();
});
