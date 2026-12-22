import { waitUntil } from "../../../../../test/found";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { bandNames, bandsAlternate } from "../../../../../test/bands";
import { renderWithDevice } from "../../../../../test/device";
import { fx, todo } from "../../../../../test/fixtures";
import {
  ELM,
  GROUP,
  LARK,
  LISINOPRIL,
  MEDICATION_ROUTES,
  medicationUrl,
  openFormTab,
  OXYBUTYNIN,
  pickerInput,
  SHEET,
  world,
} from "../medications/medicationWorld";

// The medication page in bands: the header band, then each
// part as a named band in today's order; a viewer sees the same parts as
// before and no others, and a part with nothing to show leaves no band.

const onPage = () => !!document.querySelector("main .ProseMirror") && !!document.querySelector("main h1");
const PARTS = ["Allergies", "Details", "Prescriber and pharmacy", "Refills"];

describe("the medication page's bands", () => {
  test("a writer's bands in order, the linked todos a band of their own", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(LISINOPRIL.id),
      fixtures: [world(), todo({ title: "Ask about the refill", medicationId: LISINOPRIL.id })],
      role: "caretaker",
    });
    await waitUntil(onPage, "the page");
    await waitUntil(() => bandNames().includes("Todos"), "the todos");
    expect(bandNames()).toEqual(["(header)", ...PARTS, "Notes", "Todos", "History"]);
    expect(bandsAlternate()).toBe(true);
  });

  test("a writer with no linked todos keeps the Todos band with its quick add", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(LISINOPRIL.id),
      fixtures: world(),
    });
    await waitUntil(onPage, "the page");
    expect(bandNames()).toEqual(["(header)", ...PARTS, "Notes", "Todos", "History"]);
    expect(document.querySelector("main [data-band] [data-todo-quick-add]")).toBeTruthy();
  });

  test("a viewer sees the same parts with no todos band, and the rest still alternate", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(OXYBUTYNIN.id),
      fixtures: world(),
      role: "viewer",
      theme: "light",
    });
    await waitUntil(onPage, "the page");
    expect(bandNames()).toEqual(["(header)", ...PARTS, "Notes", "History"]);
    expect(bandsAlternate()).toBe(true);
  });

  test("Details and Refills read label above value, short facts two to a row, with no box", async () => {
    const med = fx.medication({
      name: "Amlodipine",
      dose: "1 tablet",
      directions: "Take with water.\nSit for a minute before standing.",
      startedOn: "2027-05-01",
      lastFilledOn: "2027-06-01",
      quantity: "30 tablets",
      refillsLeft: 2,
      rxNumber: "RX-000123",
    });
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(med.id),
      fixtures: [...world(), med],
      width: 420,
    });
    await waitUntil(onPage, "the page");
    expect(document.querySelector('main [data-section="refills"] a')).toBeNull();
    const fact = (id: string) => document.querySelector<HTMLElement>(`main [data-detail="${id}"]`);
    const box = (id: string) => fact(id)?.getBoundingClientRect() ?? new DOMRect();
    const all = [...document.querySelectorAll<HTMLElement>("main [data-detail]")];
    expect(all.length).toBeGreaterThanOrEqual(8);
    for (const el of all) {
      const label = el.querySelector("dt")?.getBoundingClientRect() ?? new DOMRect();
      const value = el.querySelector("dd")?.getBoundingClientRect() ?? new DOMRect();
      expect(value.top).toBeGreaterThanOrEqual(label.bottom - 0.5);
      expect(value.left).toBeCloseTo(label.left, 0);
      for (const node of [el, el.parentElement ?? el]) {
        const style = getComputedStyle(node);
        expect(style.borderTopWidth).toBe("0px");
        expect(style.borderLeftWidth).toBe("0px");
        expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      }
    }
    for (const [left, right] of [
      ["type", "dose"],
      ["last-filled", "quantity"],
      ["refills-left", "rx-number"],
    ] as const) {
      expect(box(right).top).toBeCloseTo(box(left).top, 0);
      expect(box(right).left - box(left).right).toBeCloseTo(12, 0);
    }
    // The short facts first, so none sits alone beside a wide one's gap.
    expect(box("started").top).toBeLessThan(box("schedule").top);
    const directions = fact("directions")?.querySelector("dd");
    const full = fact("directions")?.parentElement?.getBoundingClientRect().width ?? 0;
    expect(box("directions").width).toBeCloseTo(full, 0);
    const line = parseFloat(getComputedStyle(directions ?? document.body).lineHeight);
    expect(directions?.getBoundingClientRect().height).toBeCloseTo(2 * line, 0);
  });

  const BARE = fx.medication({ name: "Amlodipine" });
  const adds = () =>
    ["providers", "refills"].map((id) =>
      document.querySelector<HTMLAnchorElement>(`main [data-section="${id}"] a`)?.getAttribute("href"),
    );
  const showBare = async (role: "caretaker" | "viewer") => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(BARE.id),
      fixtures: [...world(), BARE],
      role,
    });
    await waitUntil(onPage, "the page");
  };

  test("a writer's empty sections each have an Add, which opens the edit sheet at its part", async () => {
    await showBare("caretaker");
    const edit = appUrls.editMedication(GROUP, BARE.id, "list");
    expect(adds()).toEqual([edit, edit]);
    await userEvent.click(page.getByRole("link", { name: "Add refill details" }));
    await waitUntil(() => openFormTab() === "Refills", "the Refills tab");
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !SHEET() && onPage(), "the page again");
    await userEvent.click(page.getByRole("link", { name: "Add a prescriber or pharmacy" }));
    await waitUntil(() => document.activeElement === pickerInput("prescriber"), "focus on Prescriber");
    expect(openFormTab()).toBe("Essentials");
  });

  test.each([
    ["prescriber", LARK.id, null],
    ["pharmacy", null, ELM.id],
  ] as const)("with only a %s set, its section has no Add", async (kind, prescriberId, pharmacyId) => {
    const med = fx.medication({ name: "Amlodipine", prescriberId, pharmacyId });
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(med.id),
      fixtures: [...world(), med],
      role: "caretaker",
    });
    await waitUntil(onPage, "the page");
    await waitUntil(() => !!document.querySelector(`main [data-medication-provider="${kind}"]`), "the card");
    expect(page.getByRole("link", { name: "Add a prescriber or pharmacy" }).query()).toBeNull();
  });

  test("a viewer's have none", async () => {
    await showBare("viewer");
    expect(adds()).toEqual([undefined, undefined]);
  });

  test("at 420 px no band scrolls the page sideways", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(LISINOPRIL.id),
      fixtures: world(),
      width: 420,
    });
    await waitUntil(onPage, "the page");
    const root = document.documentElement;
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    for (const band of document.querySelectorAll("main [data-band]")) {
      expect(band.getBoundingClientRect().right).toBeLessThanOrEqual(root.clientWidth + 0.5);
    }
  });
});
