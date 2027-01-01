import type { DeviceRoute } from "../../../test/device";
import type { TitleState } from "~/routes/app/groups/entry/entryPage";

import { useEffect, useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DetailHeader, Page } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { EntryTitleRegion } from "~/routes/app/groups/entry/EntryTitleRegion";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PageBack } from "./PageBack";

// The page's name in the phone's bar, in the real /app frame: only once the
// page's own title is under the bar, and always the title the page has now.

const editable = (value: string): TitleState => ({
  editable: true,
  value,
  placeholder: "Title",
  required: true,
});

type Shown = "detail" | "other" | "none" | "field" | "blank" | "text";
let turnTo: (shown: Shown) => void;

function Title({ shown }: { shown: Shown }) {
  if (shown === "none") return <p>No name</p>;
  if (shown === "detail") return <DetailHeader title="Lisinopril" />;
  if (shown === "other") return <DetailHeader key="other" title="Metformin" />;
  return (
    <>
      <h1 className="sr-only">For screen readers</h1>
      <EntryTitleRegion
        state={
          shown === "text" ? { editable: false } : editable(shown === "field" ? "Visit with Dr. Lee" : "")
        }
        heading="Read by a viewer"
        kind="note"
        title={null}
        groupId={TEST_GROUP.id}
        onCommit={() => {}}
        onPick={() => {}}
      />
    </>
  );
}

/** A page with a Back, tall enough to scroll, whose title is turned while Back stays. */
function Detail({ first }: { first: Shown }) {
  const [shown, setShown] = useState(first);
  useEffect(() => {
    turnTo = setShown;
  }, []);
  return (
    <Page>
      <PageBack to={appUrls.timeline(TEST_GROUP.id)} label="Contacts" />
      <Title shown={shown} />
      <div style={{ height: 3000 }} />
    </Page>
  );
}

const otherGroup = [
  fx.group({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b03", name: "Ellery Family" }),
  fx.member({ userId: TEST_USER.id, groupId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b03", role: "owner" }),
];

const open = async (first: Shown, width = 390) => {
  const route: DeviceRoute = {
    path: "/app/groups/:groupId/detail",
    module: { default: () => <Detail first={first} /> },
  };
  await renderWithDevice({
    route,
    url: `/app/groups/${TEST_GROUP.id}/detail`,
    frame: true,
    width,
    fixtures: otherGroup,
  });
  await expect.poll(() => back()).not.toBeNull();
};

const back = () => document.querySelector<HTMLElement>("[data-page-back]");
const barTitle = () => document.querySelector<HTMLElement>("[data-title-slot] [data-bar-title]");
const barName = () => barTitle()?.textContent ?? null;
const groupName = () => document.querySelector<HTMLElement>("[data-back-group]");
/** Two frames: what a scroll changes has been told by then. */
const frames = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
const scrollTo = async (y: number) => {
  window.scrollTo(0, y);
  await expect.poll(() => window.scrollY).toBe(y);
  await frames();
};
const labelWidth = () => back()!.querySelector("span")!.getBoundingClientRect().width;

afterEach(() => window.scrollTo(0, 0));

describe("the page's name in the phone's bar", () => {
  test("only while the title is under the bar; Back is then its arrow, by the same name, and the group's name goes", async () => {
    await open("detail");
    await expect.poll(() => groupName()?.checkVisibility()).toBe(true);
    await frames();
    expect(barName()).toBeNull();
    expect(labelWidth()).toBeGreaterThan(20);

    // Half under the bar, the title still reads on the page.
    const box = document.querySelector("h1")!.getBoundingClientRect();
    const header = document.querySelector("[data-app-header]")!.getBoundingClientRect();
    await scrollTo(Math.round(box.top + box.height / 2 - header.bottom));
    expect(barName()).toBeNull();

    await scrollTo(600);
    await expect.poll(barName).toBe("Lisinopril");
    expect(barTitle()?.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(labelWidth()).toBeLessThanOrEqual(1);
    await expect
      .element(page.getByRole("banner").getByRole("link", { name: "Contacts", exact: true }))
      .toBeInTheDocument();
    expect(groupName()?.checkVisibility()).toBe(false);

    await scrollTo(0);
    await expect.poll(barName).toBeNull();
    expect(labelWidth()).toBeGreaterThan(20);
    expect(groupName()?.checkVisibility()).toBe(true);
  });

  test("an entry's is what its field holds, and an empty field's none", async () => {
    await open("field");
    await userEvent.fill(page.getByRole("textbox"), "Visit with Dr. Moss");
    await scrollTo(600);
    await expect.poll(barName).toBe("Visit with Dr. Moss");
    turnTo("text");
    await expect.poll(barName).toBe("Read by a viewer");
    await scrollTo(0);
    turnTo("blank");
    await expect.element(page.getByRole("textbox")).toHaveValue("");
    await scrollTo(600);
    expect(barName()).toBeNull();
  });

  test("a title that comes late, is replaced or goes while Back stays: the bar has the one the page has", async () => {
    await open("none");
    await scrollTo(600);
    expect(barName()).toBeNull();
    turnTo("detail");
    await expect.poll(barName).toBe("Lisinopril");
    const said: (string | null)[] = [];
    const watch = new MutationObserver(() => said.push(barName()));
    turnTo("other");
    watch.observe(document.querySelector("[data-title-slot]")!, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    await expect.poll(barName).toBe("Metformin");
    watch.disconnect();
    expect(said).not.toContain("Lisinopril");
    turnTo("none");
    await expect.poll(barName).toBeNull();
  });

  test("too little room shows none, and it is tried again once the text is smaller, or the title was back in view", async () => {
    await open("detail");
    const root = document.documentElement;
    try {
      root.style.fontSize = "40px";
      await scrollTo(1500);
      expect(barName()).toBeNull();
      root.style.fontSize = "";
      await expect.poll(barName).toBe("Lisinopril");
    } finally {
      root.style.fontSize = "";
    }
    await scrollTo(0);
    await expect.poll(barName).toBeNull();

    // A control inside the bar takes the room, then goes: the bar's own width never changes.
    const control = document.createElement("div");
    control.style.cssText = "flex: none; width: 200px";
    document.querySelector("[data-title-slot]")!.after(control);
    await scrollTo(600);
    expect(barName()).toBeNull();
    control.remove();
    await scrollTo(0);
    await scrollTo(600);
    await expect.poll(barName).toBe("Lisinopril");
  });

  test("from `sm` up there is none", async () => {
    await open("detail", 640);
    await scrollTo(600);
    expect(document.querySelector("[data-bar-title]")).toBeNull();
    await page.viewport(600, 900);
    await expect.poll(barName).toBe("Lisinopril");
    await page.viewport(640, 900);
    await expect.poll(() => document.querySelector("[data-bar-title]")).toBeNull();
  });
});
