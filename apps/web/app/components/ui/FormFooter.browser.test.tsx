import type { FormEvent, ReactNode } from "react";

import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { FormFooter } from "./index";

const inForm = (footer: ReactNode) => <form onSubmit={(e) => e.preventDefault()}>{footer}</form>;

describe("FormFooter", () => {
  test("Cancel comes before the submit button, and as a link navigates", async () => {
    const { screen, location } = await renderInRouter(
      inForm(<FormFooter submitLabel="Save" cancel={{ label: "Cancel", to: "/back" }} />),
      { url: "/form" },
    );
    const cancel = screen.getByRole("link", { name: "Cancel" });
    const save = screen.getByRole("button", { name: "Save" });
    expect(
      cancel.element().compareDocumentPosition(save.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await expect.element(save).toHaveAttribute("type", "submit");
    await userEvent.click(cancel);
    await expect.poll(location).toBe("/back");
  });

  test("Cancel as a callback calls it and doesn't submit; busy disables and relabels the submit; the status slot renders", async () => {
    const onCancel = vi.fn();
    const onSubmit = vi.fn((e: FormEvent) => e.preventDefault());
    const { screen } = await renderInRouter(
      <>
        <form onSubmit={onSubmit}>
          <FormFooter submitLabel="Save" cancel={{ label: "Cancel", onCancel }} />
        </form>
        {inForm(<FormFooter submitLabel="Save" busy busyLabel="Saving…" />)}
        {inForm(<FormFooter align="start" submitLabel="Save" status={<p role="status">Saved.</p>} />)}
        {inForm(<FormFooter submitLabel="Send" status={<p role="alert">Couldn't send.</p>} />)}
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
    await expect.element(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await expect.element(screen.getByRole("status")).toHaveTextContent("Saved.");
    await expect.element(screen.getByRole("alert")).toHaveTextContent("Couldn't send.");
  });
});
