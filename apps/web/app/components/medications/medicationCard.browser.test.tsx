import type { DeviceRoute } from "../../../test/device";

import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { recordTag, tag } from "../../../test/fixtures";
import { waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { List } from "~/components/ui";
import {
  GROUP,
  LARK,
  LISINOPRIL,
  MEDICATION_ROUTES,
  medicationUrl,
  OXYBUTYNIN,
  plain,
  world,
} from "~/routes/app/groups/medications/medicationWorld";
import * as provider from "~/routes/app/groups/provider/route";
import * as search from "~/routes/app/groups/search/route";
import { MedicationCard } from "./MedicationCard";

// The one medication display (B-961): the same
// medication reads the same on a provider's page and in search (its name
// linking to its page, its summary, its tags' chips), a stopped one is
// muted with its marker, an easy role's search result opens its read-only
// sheet rather than the page, a removed one reads "Removed medication" (never its name) with no link,
// and `open={null}` is a plain name.

const HEART = tag("Heart");
const fixtures = () => [...world(), HEART, recordTag(HEART.id, LISINOPRIL.id, "medicationId")];
const ROUTES: DeviceRoute[] = [
  ...MEDICATION_ROUTES,
  { path: "/app/groups/:groupId/contacts/:providerId", module: provider },
  { path: "/app/groups/:groupId/search", module: search },
];
/** The card's own fields, for rendering it alone. */
const SHOWN = { id: LISINOPRIL.id, name: "Lisinopril", strength: "10 mg" };
const searchUrl = (q: string) => `/app/groups/${GROUP}/search?q=${encodeURIComponent(q)}`;

const card = (where: string, id: string) =>
  document.querySelector<HTMLElement>(`${where} [data-medication-id="${id}"]`);
const nameOf = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-medication-name]");

/** What the card shows, wherever it is. */
const shown = (row: HTMLElement) => ({
  name: plain(nameOf(row)),
  link: nameOf(row)?.getAttribute("href"),
  summary: row.querySelector("[data-medication-summary]")?.textContent?.trim(),
  chips: [...row.querySelectorAll("[data-tag-chip]")].map((c) => c.textContent?.trim()),
});

/** Lisinopril's card, as both places show it. */
const LISINOPRIL_CARD = {
  name: "Lisinopril 10 mg",
  link: medicationUrl(LISINOPRIL.id),
  summary: expect.stringContaining("1 tablet") as unknown,
  chips: ["Heart"],
};

describe("the one medication card", () => {
  test("on a provider's page: its role above the name, the name linking to its page, the summary, its tags", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: `/app/groups/${GROUP}/contacts/${LARK.id}`,
      fixtures: fixtures(),
    });
    await waitUntil(() => !!card("main [data-provider-medications]", LISINOPRIL.id), "the region");
    const row = card("main [data-provider-medications]", LISINOPRIL.id)!;
    expect(shown(row)).toEqual(LISINOPRIL_CARD);
    expect(row.querySelector("[data-medication-label]")?.textContent).toBe("Prescribes");
    // The owner's chips there are plain: no add tag, no ×.
    expect(
      document.querySelector("main [data-provider-medications] :is([data-quick-tag-add], [data-tag-remove])"),
    ).toBeNull();
  });

  test("in search: the same card, its name marked", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: searchUrl("lisinopril"),
      fixtures: fixtures(),
      search: true,
    });
    await waitUntil(() => !!card("", LISINOPRIL.id), "the result");
    const row = card("", LISINOPRIL.id)!;
    expect(row.dataset.result).toBe("medication");
    expect(shown(row)).toEqual(LISINOPRIL_CARD);
    expect(nameOf(row)?.querySelector("mark")?.textContent).toMatch(/^lisinopril$/i);
  });

  test("what is in it is a line of its own, unless the name says it", async () => {
    const lines = [{ name: "zinc", strength: "11 mg" }, { name: "iron" }];
    const Cards = () => (
      <List>
        <MedicationCard
          medication={{ ...SHOWN, id: "own", name: "Daily Multi", ingredients: { lines } }}
          groupId={GROUP}
          data-card="own"
        />
        <MedicationCard
          medication={{ ...SHOWN, id: "named", name: "Zinc-iron", ingredients: { lines } }}
          groupId={GROUP}
          data-card="named"
        />
      </List>
    );
    await renderWithDevice({
      route: { path: "/app/groups/:groupId/x", module: { default: Cards } },
      url: `/app/groups/${GROUP}/x`,
      fixtures: world(),
    });
    await waitUntil(() => !!document.querySelector('[data-card="named"]'), "the cards");
    const said = (id: string) => {
      const row = document.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
      return [plain(nameOf(row)), row.querySelector("[data-medication-ingredients]")?.textContent];
    };
    expect(said("own")).toEqual(["Daily Multi", "zinc, iron"]);
    expect(said("named")).toEqual(["Zinc-iron (zinc 11 mg, iron)", undefined]);
  });

  test("a search for what only its notes show says so, though a strength the card leaves out has it too", async () => {
    const brand = fx.medication({
      name: "Daily Multi",
      ingredients: { lines: [{ name: "zinc", strength: "11 mg" }, { name: "iron" }] },
    });
    const notes = fx.document({
      ownerId: brand.id,
      subject: "medication",
      text: "Ask about the 11 on the box.",
    });
    await renderWithDevice({
      route: ROUTES,
      url: searchUrl("multi 11"),
      fixtures: [...fixtures(), brand, notes],
      search: true,
    });
    await waitUntil(() => !!card("", brand.id), "the result");
    expect(card("", brand.id)!.querySelector("[data-snippet]")?.textContent).toContain("on the box");
  });

  test("a stopped medication in search is muted and marked", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: searchUrl("oxybutynin"),
      fixtures: fixtures(),
      search: true,
    });
    await waitUntil(() => !!card("", OXYBUTYNIN.id), "the result");
    const row = card("", OXYBUTYNIN.id)!;
    expect(row.hasAttribute("data-stopped")).toBe(true);
    expect(row.querySelector("[data-marker]")?.textContent).toBe("Discontinued");
  });

  test("an easy role's search result opens its read-only sheet, not the page", async () => {
    const device = await renderWithDevice({
      route: ROUTES,
      url: searchUrl("lisinopril"),
      fixtures: fixtures(),
      role: "easy_helper",
      search: true,
    });
    await waitUntil(() => !!card("", LISINOPRIL.id), "the result");
    const row = card("", LISINOPRIL.id)!;
    expect(row.querySelector("a[data-medication-name]")).toBeNull();
    await userEvent.click(getByCss(`[data-medication-id="${LISINOPRIL.id}"] button[data-medication-name]`));
    await waitUntil(
      () =>
        document.querySelector<HTMLElement>("[role=dialog] [data-easy-sheet]")?.dataset.easySheet ===
        "medication",
      "the medication's sheet",
    );
    expect(device.location()).toBe(searchUrl("lisinopril"));
  });

  test('a removed one reads "Removed medication", never its name, with no link or actions; open={null} is a plain name', async () => {
    await renderWithDevice({
      url: `/app/groups/${GROUP}/medications`,
      element: (
        <List>
          <MedicationCard
            medication={SHOWN}
            groupId={GROUP}
            removed
            actions={<button type="button">Log</button>}
            data-medication-id="removed"
          />
          <MedicationCard medication={SHOWN} groupId={GROUP} open={null} data-medication-id="plain" />
        </List>
      ),
    });
    const removed = card("", "removed")!;
    expect(nameOf(removed)?.textContent).not.toContain(SHOWN.name);
    expect(removed.hasAttribute("data-removed")).toBe(true);
    expect(removed.querySelector("a, button")).toBeNull();

    const bare = card("", "plain")!;
    expect(nameOf(bare)?.tagName).toBe("SPAN");
    expect(plain(nameOf(bare))).toBe("Lisinopril 10 mg");
    expect(bare.querySelector("a, button")).toBeNull();
  });

  test("a word wider than a narrow card breaks inside it, and never runs over the page's edge", async () => {
    await renderWithDevice({
      url: `/app/groups/${GROUP}/medications`,
      width: 320,
      element: (
        <List>
          <MedicationCard
            medication={{ ...SHOWN, name: "Pseudohypoparathyroidismextendedrelease" }}
            groupId={GROUP}
            actions={<button type="button">Log</button>}
            data-medication-id="long"
          />
        </List>
      ),
    });
    const row = card("", "long")!;
    const name = nameOf(row)!.getBoundingClientRect();
    expect(name.right).toBeLessThanOrEqual(row.getBoundingClientRect().right);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  });

  test("its quiet lines run the row's width under + Log, a dose's pill at their bottom right, with room by the type pill", async () => {
    await renderWithDevice({
      url: `/app/groups/${GROUP}/medications`,
      element: (
        <List>
          <MedicationCard
            medication={SHOWN}
            groupId={GROUP}
            type="otc"
            actions={<button type="button">Log</button>}
            status={<span data-pill="">Due</span>}
            notes={<p data-note="">Twice today</p>}
            data-medication-id="typed"
          >
            <p data-line="">{"Take one tablet every morning with breakfast and water ".repeat(3)}</p>
          </MedicationCard>
        </List>
      ),
    });
    const row = card("", "typed")!;
    const box = (css: string) => row.querySelector<HTMLElement>(css)!.getBoundingClientRect();
    const end = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
    const actions = box("[data-card-actions]");
    const line = box("[data-line]");
    const pill = box("[data-pill]");
    const name = box("[data-medication-name]");

    // Beside the name; the lines below both, up to the state pill at the padding.
    expect(actions.right).toBeCloseTo(end, 0);
    expect(actions.left).toBeGreaterThanOrEqual(name.right);
    expect(line.top).toBeGreaterThanOrEqual(actions.bottom);
    expect(line.right).toBeCloseTo(pill.left - 8, 0);
    expect(pill.right).toBeCloseTo(end, 0);
    expect(pill.top).toBeGreaterThanOrEqual(actions.bottom);
    expect(pill.bottom).toBeCloseTo(line.bottom, 0);

    expect(name.left - box("[data-medication-type]").right).toBeGreaterThanOrEqual(8);
    expect(box("[data-note]").left).toBeCloseTo(name.left, 0);

    // What a tap lands on: the action itself, and on a quiet line the name stretched over the card.
    const hit = (r: DOMRect) => document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    expect(hit(actions)?.closest("button")?.textContent).toBe("Log");
    expect(hit(line)).toBe(nameOf(row));
  });

  test("names and notes start at one edge with a type, without one and removed", async () => {
    await renderWithDevice({
      url: `/app/groups/${GROUP}/medications`,
      element: (
        <List>
          {(["typed", "untyped", "removed"] as const).map((id) => (
            <MedicationCard
              key={id}
              medication={SHOWN}
              groupId={GROUP}
              type={id === "untyped" ? null : "otc"}
              removed={id === "removed"}
              notes={<p data-note="">Twice today</p>}
              data-medication-id={id}
            />
          ))}
        </List>
      ),
    });
    const lefts = ["typed", "untyped", "removed"].flatMap((id) =>
      ["[data-medication-name]", "[data-note]"].map((css) =>
        Math.round(card("", id)!.querySelector(css)!.getBoundingClientRect().left),
      ),
    );
    expect(new Set(lefts).size).toBe(1);
  });

  test("with no state pill, a long quiet line reaches the row's padding past + Log", async () => {
    await renderWithDevice({
      url: `/app/groups/${GROUP}/medications`,
      element: (
        <List>
          <MedicationCard
            medication={SHOWN}
            groupId={GROUP}
            actions={<button type="button">Log</button>}
            data-medication-id="log"
          >
            <p data-line="">{"Take one tablet every morning with breakfast and water ".repeat(3)}</p>
          </MedicationCard>
        </List>
      ),
    });
    const row = card("", "log")!;
    const end = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
    const line = row.querySelector<HTMLElement>("[data-line]")!.getBoundingClientRect();
    expect(line.right).toBeCloseTo(end, 0);
    expect(line.right).toBeGreaterThan(
      row.querySelector<HTMLElement>("[data-card-actions]")!.getBoundingClientRect().left,
    );
  });

  test("in a narrow card a wrap never parts the number from its unit", async () => {
    await renderWithDevice({
      url: `/app/groups/${GROUP}/medications`,
      element: (
        <div data-narrow="">
          <List>
            <MedicationCard
              medication={{ ...SHOWN, name: "Ibuprofen", strength: "600 mg" }}
              groupId={GROUP}
              data-medication-id="narrow"
            />
          </List>
        </div>
      ),
    });
    const narrow = document.querySelector<HTMLElement>("[data-narrow]")!;
    const name = nameOf(card("", "narrow")!)!;
    const text = name.firstChild!;
    const top = (word: string) => {
      const range = document.createRange();
      const start = text.textContent!.indexOf(word);
      range.setStart(text, start);
      range.setEnd(text, start + word.length);
      return range.getBoundingClientRect().top;
    };
    // Every width, so one of them breaks between the number and its unit if anything can.
    let wrapped = false;
    for (let width = 260; width >= 128; width -= 2) {
      narrow.style.width = `${width}px`;
      expect(top("mg"), `at ${width}px`).toBe(top("600"));
      wrapped ||= top("600") > top("Ibuprofen");
    }
    expect(wrapped).toBe(true);
  });
});
