import { describe, expect, test } from "vitest";

import { rgba } from "../test";
import { renderInRouter } from "../test/render";
import { Page, Section } from "./index";

const bg = (el: Element) => rgba(getComputedStyle(el).backgroundColor).join();
const bands = () => [...document.querySelectorAll("main[data-bands] > [data-band]")];

/** A part that renders nothing, as a hidden-by-role or empty part does. */
function Nothing() {
  return null;
}

const References = () => (
  <>
    <div className="bg-base-200" data-ref="base-200" />
    <div className="bg-base-100" data-ref="base-100" />
  </>
);
const ref = (name: string) => bg(document.querySelector(`[data-ref="${name}"]`)!);

describe("Section in a banded Page", () => {
  test("bands alternate base-200 and base-100 from the first, also past a part that renders nothing", async () => {
    await renderInRouter(
      <>
        <References />
        <Page bands>
          <Section>
            <h1>Metformin</h1>
          </Section>
          <Section title="Details">a</Section>
          <Nothing />
          <Section title="Refills">b</Section>
          <Section title="Notes">c</Section>
        </Page>
      </>,
    );
    const [page200, card100] = [ref("base-200"), ref("base-100")];
    expect(page200).not.toBe(card100);
    expect(bands().map(bg)).toEqual([page200, card100, page200, card100]);
  });

  test("the page's width is its bands' columns: the frame widens them from lg, and without it they stay the default", async () => {
    const columns = async (width?: "frame") => {
      const { screen } = await renderInRouter(
        <Page bands width={width}>
          <Section title="Details">
            <p data-content="">a</p>
          </Section>
        </Page>,
        { width: 1280 },
      );
      const content = document.querySelector("[data-content]")!.getBoundingClientRect().width;
      await screen.unmount();
      return content;
    };
    expect([await columns("frame"), await columns()]).toEqual([1024, 640]);
  });

  test("a titled Section is a region named by its heading; an untitled one isn't a region", async () => {
    const { screen } = await renderInRouter(
      <Page bands>
        <Section>
          <p>Header</p>
        </Section>
        <Section
          title="Refills"
          id="refills"
          actions={<button type="button">Add</button>}
          description="Quiet"
        >
          <p>None yet.</p>
        </Section>
        <Section aria-label="Allergies">
          <p>No known allergies</p>
        </Section>
      </Page>,
    );
    const refills = screen.getByRole("region", { name: "Refills" });
    await expect.element(refills).toBeInTheDocument();
    expect(refills.element().getAttribute("data-section")).toBe("refills");
    await expect.element(refills.getByRole("heading", { level: 2, name: "Refills" })).toBeVisible();
    await expect.element(refills.getByRole("button", { name: "Add" })).toBeVisible();
    await expect.element(screen.getByRole("region", { name: "Allergies" })).toBeInTheDocument();
    expect(document.querySelectorAll("main section")).toHaveLength(2);
  });
});
