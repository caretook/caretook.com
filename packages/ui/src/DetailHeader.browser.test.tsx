import { Pill } from "lucide-react";
import { describe, expect, test } from "vitest";

import { renderInRouter } from "../test/render";
import { Badge, DetailHeader } from "./index";

const region = (name: string) => document.querySelector<HTMLElement>(`header [data-region="${name}"]`);

describe("DetailHeader", () => {
  test("the title is the page's h1, and each part lands in its region", async () => {
    const { screen } = await renderInRouter(
      <main>
        <DetailHeader
          icon={Pill}
          title="Metformin 500 mg"
          titleProps={{ "data-example-name": "" }}
          badges={<Badge>Stopped</Badge>}
          details="Tablet · 1 with breakfast"
          detailsProps={{ "data-example-details": "" }}
          editors={<span data-person="a">A</span>}
          actions={<button type="button">Edit</button>}
          data-example-header=""
        />
      </main>,
    );
    const h1 = screen.getByRole("heading", { level: 1, name: "Metformin 500 mg" });
    await expect.element(h1).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(region("title")?.querySelector("h1")?.hasAttribute("data-example-name")).toBe(true);
    expect(region("title")?.querySelector("h1")?.hasAttribute("data-page-title")).toBe(true);
    expect(region("badges")?.textContent).toBe("Stopped");
    expect(region("title")?.contains(region("badges"))).toBe(true);
    expect(region("details")?.textContent).toBe("Tablet · 1 with breakfast");
    expect(region("details")?.hasAttribute("data-example-details")).toBe(true);
    expect(region("editors")?.querySelector("[data-person]")).toBeTruthy();
    expect(region("actions")?.querySelector("button")?.textContent).toBe("Edit");
    expect(document.querySelector("header[data-example-header]")).toBeTruthy();
    // The icon is decorative.
    expect(region("icon")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("an empty region renders nothing, and media replaces the icon", async () => {
    await renderInRouter(
      <DetailHeader
        icon={Pill}
        media={<span data-avatar="">MJ</span>}
        title="Lisinopril"
        badges={false}
        details=""
        editors={null}
        actions={false}
      />,
    );
    for (const name of ["badges", "details", "editors", "actions", "icon"]) {
      expect(region(name), name).toBeNull();
    }
    expect(region("title")).toBeTruthy();
    expect(region("media")?.querySelector("[data-avatar]")).toBeTruthy();
  });
});
