import { useRef, useState } from "react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { FormTabs, KitProvider, revealField } from "./index";

// FormTabs: the page tabs' look as a tablist whose panels switch in place.
// The look itself (bar, sections, fill, contrast) is TabNav's, tested in
// TabNav.browser.test.tsx.

const tablist = () => page.getByRole("tablist", { name: "Medication sections" });
const tab = (name: string) => tablist().getByRole("tab", { name, exact: false });

function MedicationTabs({ serverIssue = false }: { serverIssue?: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const [submitted, setSubmitted] = useState<string>("");
  const [issue, setIssue] = useState(false);
  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))));
      }}
    >
      <FormTabs
        label="Medication sections"
        tabs={[
          {
            id: "essentials",
            label: "Essentials",
            panel: (
              <label>
                Name
                <input name="name" required defaultValue="Ibuprofen" />
              </label>
            ),
          },
          {
            id: "details",
            label: "Details",
            hasContent: true,
            panel: (
              <label>
                Directions
                <input name="directions" aria-invalid={issue || undefined} />
              </label>
            ),
          },
          {
            id: "refills",
            label: "Refills",
            panel: (
              <label>
                Rx number
                <input name="rx" required={!serverIssue} />
              </label>
            ),
          },
        ]}
      />
      <button type="submit">Save</button>
      <button
        type="button"
        onClick={() => {
          setIssue(true);
          // The issue renders first; then the form shows it.
          requestAnimationFrame(() => revealField(form.current));
        }}
      >
        Server says no
      </button>
      <output>{submitted}</output>
    </form>
  );
}

describe("FormTabs", () => {
  test("click and arrow keys switch panels in place; hidden panels stay mounted, keep values and submit", async () => {
    await renderInRouter(<MedicationTabs serverIssue />, { url: "/m/new" });
    await expect.element(tab("Essentials")).toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByRole("textbox", { name: "Name" })).toBeVisible();
    // Every panel is in the DOM, the hidden ones hidden.
    expect(document.querySelectorAll('[role="tabpanel"]')).toHaveLength(3);
    await expect
      .element(page.getByRole("textbox", { name: "Rx number", includeHidden: true }))
      .toBeInTheDocument();
    await expect.element(page.getByRole("textbox", { name: "Rx number" })).not.toBeInTheDocument();

    await userEvent.click(tab("Refills"));
    await expect.element(tab("Refills")).toHaveAttribute("aria-selected", "true");
    await userEvent.fill(page.getByRole("textbox", { name: "Rx number" }), "RX-0001");
    expect(location.pathname).toBe("/");

    // Arrow keys move and select, wrapping; only the selected tab is tabbable.
    (tab("Refills").element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(tab("Essentials")).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(tab("Essentials").element());
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(tab("Details")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(tab("Essentials")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{End}");
    await expect.element(tab("Refills")).toHaveAttribute("aria-selected", "true");
    expect(
      tablist()
        .getByRole("tab")
        .elements()
        .map((t) => t.tabIndex),
    ).toEqual([-1, -1, 0]);
    await userEvent.keyboard("{Home}");
    await expect.element(tab("Essentials")).toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByRole("textbox", { name: "Rx number" })).not.toBeInTheDocument();

    // The value typed on Refills survived and submits from Essentials.
    await expect
      .element(page.getByRole("textbox", { name: "Rx number", includeHidden: true }))
      .toHaveValue("RX-0001");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent('{"name":"Ibuprofen","directions":"","rx":"RX-0001"}');

    // revealField shows a server issue's field: its tab, focus, and the error marker.
    await userEvent.click(page.getByRole("button", { name: "Server says no" }));
    await expect.element(tab("Details")).toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByRole("textbox", { name: "Directions" })).toHaveFocus();
    await expect.element(tab("Details")).toHaveAccessibleName("Details, filled in, has an error");
  });

  test("the markers are read in the app's words", async () => {
    const useSpanish = () => ({
      words: { tabFilled: "con datos", tabCheck: "revísalo", tabError: "tiene un error" },
    });
    await renderInRouter(
      <KitProvider useSettings={useSpanish}>
        <FormTabs
          label="Medication sections"
          tabs={[
            { id: "a", label: "Esencial", panel: <p>uno</p> },
            { id: "b", label: "Detalles", hasContent: true, check: true, error: true, panel: <p>dos</p> },
          ]}
        />
      </KitProvider>,
    );
    await expect
      .element(tab("Detalles"))
      .toHaveAccessibleName("Detalles, con datos, revísalo, tiene un error");
  });

  test("a tab's content marker says a field on it wants checking, in the warning's tint", async () => {
    await renderInRouter(
      <FormTabs
        label="Medication sections"
        tabs={[
          { id: "a", label: "Essentials", panel: <p>one</p> },
          { id: "b", label: "Details", hasContent: true, check: true, panel: <p>two</p> },
          // No content, nothing to check.
          { id: "c", label: "Refills", check: true, panel: <p>three</p> },
        ]}
      />,
      { url: "/m/new" },
    );
    await expect.element(tab("Details")).toHaveAccessibleName("Details, filled in, check it");
    expect(tab("Details").element().querySelector('[data-tab-marker="check"]')).not.toBeNull();
    expect(tab("Refills").element().querySelector("[data-tab-marker]")).toBeNull();
  });

  test("an invalid field on a hidden panel switches to its tab, focuses it and marks the tab", async () => {
    await renderInRouter(<MedicationTabs />, { url: "/m/new" });
    await expect.element(tab("Essentials")).toHaveAttribute("aria-selected", "true");
    await expect.element(tab("Refills")).not.toHaveAttribute("aria-label");
    // The content marker shows when told to.
    await expect.element(tab("Details")).toHaveAccessibleName("Details, filled in");
    expect(tab("Details").element().querySelector('[data-tab-marker="content"]')).not.toBeNull();
    expect(tab("Essentials").element().querySelector("[data-tab-marker]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Save" }));

    await expect.element(tab("Refills")).toHaveAttribute("aria-selected", "true");
    const rx = page.getByRole("textbox", { name: "Rx number" });
    await expect.element(rx).toBeVisible();
    await expect.element(rx).toHaveFocus();
    await expect.element(tab("Refills")).toHaveAccessibleName("Refills, has an error");
    expect(tab("Refills").element().querySelector('[data-tab-marker="error"]')).not.toBeNull();
    await expect.element(page.getByRole("status")).toHaveTextContent("");

    // Fixing the field clears the marker.
    await userEvent.fill(rx, "RX-0002");
    await expect.element(tab("Refills")).toHaveAccessibleName("Refills");
    expect(tab("Refills").element().querySelector('[data-tab-marker="error"]')).toBeNull();
  });

  test("a tap takes focus off the old panel's field onto the tab, with no ring even after a key press; keyboard focus draws one", async () => {
    await renderInRouter(<MedicationTabs />, { url: "/m/new" });
    const name = page.getByRole("textbox", { name: "Name" }).element() as HTMLInputElement;
    let changed = false;
    name.addEventListener("change", () => (changed = true));
    await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Naproxen");
    await userEvent.click(tab("Refills"));
    // The field blurred (its change committed) and focus stayed in the form.
    expect(changed).toBe(true);
    expect(document.activeElement).toBe(tab("Refills").element());
    await userEvent.keyboard("{Shift}");
    expect(getComputedStyle(tab("Refills").element()).outlineStyle).toBe("none");
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(tab("Details")).toHaveAttribute("aria-selected", "true");
    expect(getComputedStyle(tab("Details").element()).outlineStyle).toBe("solid");
  });
});
