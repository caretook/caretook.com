import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { PageBack } from "~/components/shell";
import { DetailHeader, Page } from "~/components/ui";
import { APP_HEADER_HEIGHT } from "~/lib/app-shell/appHeader";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// B-848: across the medium widths (the header's section links show from
// `sm`, 640px), the links never run into the group menu or the account
// menu, every link stays on screen, and a long recipient name truncates in
// the group menu instead of pushing them. Below `lg` the links show their
// words only while the group's whole name fits beside them (B-3253).

/** A second group whose recipient has a long name. */
const LONG = {
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b03",
  recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c03",
};
const longGroup = [
  fx.group({ id: LONG.id, name: "Ellery Family" }),
  fx.recipient({
    id: LONG.recipient,
    groupId: LONG.id,
    name: "Josephine Ellery",
    preferredName: "Great-Grandmother Josephine Alexandra",
  }),
  fx.member({ userId: TEST_USER.id, groupId: LONG.id, role: "owner" }),
];

const header = () => document.querySelector("body header")!;
const groupButton = () => page.getByRole("button", { name: /switch care group$/ });
const userButton = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });
const searchLink = () => page.getByRole("link", { name: "Search this care group" });
const LINKS = '[data-region="sections"] nav a';

type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

const intersects = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const links = () => [...document.querySelectorAll<HTMLElement>(LINKS)];
/** Each link's word is on screen (icons alone keep it for screen readers), all four alike. */
const worded = () => {
  const shown = new Set(links().map((a) => a.querySelector("span")!.getBoundingClientRect().width > 8));
  expect(shown.size, "all four words or none").toBe(1);
  return shown.has(true);
};
const nameCut = () => {
  const name = header().querySelector("[data-group-name]")!;
  return name.scrollWidth > name.clientWidth;
};

// The widths that differ: the narrowest with links, a tablet, and both sides
// of the `lg` break, from which the words always show. `fits`: the words and
// the whole name do.
const CASES = [
  ["a short name", TEST_GROUP.id, "en", { 640: false, 820: true, 1024: true }],
  ["a long name", LONG.id, "en", { 640: false, 820: false, 1023: true, 1024: true }],
  ["a short name in Spanish", TEST_GROUP.id, "es", { 768: false, 820: true, 1023: true }],
  ["a long name in Spanish", LONG.id, "es", { 820: false, 1023: true }],
] as const;

describe("the header at medium widths", () => {
  afterEach(() => applyLanguage("en"));

  for (const [label, groupId, language, widths] of CASES)
    test(`${label}: words only where the whole name fits too, and the links clear the group menu and the account menu`, async () => {
      await applyLanguage(language);
      await renderWithDevice({
        route: PROBE,
        url: `/app/groups/${groupId}/timeline`,
        frame: true,
        fixtures: [fx.note({ text: "Slept well" }), ...longGroup],
      });
      await expect.poll(() => links().length).toBe(4);
      await expect.poll(() => header().querySelector("[data-group-name]")).not.toBeNull();
      const menu = header().querySelector("button:has([data-group-name])")!;
      const account = header().querySelector('[data-region="user"] button')!;
      for (const [at, fits] of Object.entries(widths)) {
        await page.viewport(Number(at), 900);
        await expect.poll(worded, { message: `words at ${at}` }).toBe(fits);
        if (fits && Number(at) < 1024) expect(nameCut(), `the whole name at ${at}`).toBe(false);
        const group = menu.getBoundingClientRect();
        const user = account.getBoundingClientRect();
        const viewport = document.documentElement.clientWidth;
        for (const link of links()) {
          const r = link.getBoundingClientRect();
          const name = `${link.textContent?.trim()} at ${at}`;
          expect(intersects(r, group), `${name} and the group menu`).toBe(false);
          expect(intersects(r, user), `${name} and the account menu`).toBe(false);
          expect(r.left, `${name} on screen`).toBeGreaterThanOrEqual(0);
          expect(r.right, `${name} on screen`).toBeLessThanOrEqual(viewport);
        }
        expect(group.right, "the group menu before the links").toBeLessThanOrEqual(
          links()[0]!.getBoundingClientRect().left,
        );
        expect(group.width, "the group menu keeps room for its name").toBeGreaterThan(80);
        expect(user.right).toBeLessThanOrEqual(viewport);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport);
      }
      // Back to the first width, the first answer: it never depends on what showed before.
      const [first, fitsFirst] = Object.entries(widths)[0]!;
      await page.viewport(Number(first), 900);
      await expect.poll(worded, { message: `words back at ${first}` }).toBe(fitsFirst);
    });
});

// B-3192: the header is an app's bar: no logo, the group menu leading on the
// page's gutter, or a plain title where there is no menu. The demo keeps its logo.

describe("what leads the header", () => {
  const logo = () => header().querySelector("[data-logo]");
  const home = () => header().querySelector<HTMLAnchorElement>('[data-region="group"] > a');
  const open = async (
    role: "owner" | "easy_helper",
    fixtures = [fx.group()],
    groupId: string = TEST_GROUP.id,
  ) => {
    await renderWithDevice({
      route: PROBE,
      url: `/app/groups/${groupId}/timeline`,
      frame: true,
      width: 390,
      role,
      fixtures,
    });
    await expect.element(userButton()).toBeVisible();
  };
  afterEach(() => void vi.unstubAllEnvs());

  test("the group menu, its name on the 16px gutter", async () => {
    await open("owner");
    await expect.element(groupButton()).toBeVisible();
    expect(logo()).toBeNull();
    expect(home()).toBeNull();
    const name = groupButton().element().querySelector(".truncate");
    expect(name?.getBoundingClientRect().left).toBeCloseTo(16, 0);
  });

  test("with no group menu, the group's name as a plain title, linking home", async () => {
    await open("easy_helper");
    await expect.poll(() => home()?.textContent).toBe("Grandma June");
    expect(logo()).toBeNull();
    expect(home()?.getAttribute("href")).toBe("/app");
  });

  test("on the demo the logo stays, and fits a phone beside a long name, Ask to join and the rest", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    await open("owner", longGroup, LONG.id);
    await expect.element(groupButton()).toBeVisible();
    await expect.poll(() => logo()?.checkVisibility()).toBe(true);
    const shown = [...header().querySelectorAll("a, button")]
      .filter((el) => el.checkVisibility() && !el.closest("dialog"))
      .map((el) => ({
        name: el.getAttribute("aria-label") ?? el.textContent,
        box: el.getBoundingClientRect(),
      }));
    const overlaps = shown.flatMap((a, i) =>
      shown
        .slice(i + 1)
        .flatMap((b) =>
          intersects(a.box, b.box)
            ? [`${a.name} ${JSON.stringify(a.box)} / ${b.name} ${JSON.stringify(b.box)}`]
            : [],
        ),
    );
    expect(overlaps).toEqual([]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  });
});

// B-1143: search, the group menu and the account menu each take a tap at
// least 44×44px (a hit area around the 32px look), without the areas overlapping or the header growing or wrapping.

const TAP = 44;

/** A control's hit area: its `::before`, centred on it, at least the control's own size. */
const hitArea = (el: Element) => {
  const r = el.getBoundingClientRect();
  const before = getComputedStyle(el, "::before");
  const w = Math.max(r.width, parseFloat(before.width) || 0);
  const h = Math.max(r.height, parseFloat(before.height) || 0);
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  return new DOMRect(x - w / 2, y - h / 2, w, h);
};

/** A tap at (x, y) reaches `el`. */
const reaches = (el: Element, x: number, y: number) => {
  const hit = document.elementFromPoint(x, y);
  return !!hit && el.contains(hit);
};

afterEach(() => {
  document.body.style.minHeight = "";
  window.scrollTo(0, 0);
});

describe("the header's tap targets", () => {
  for (const width of [320, 640])
    test(`at ${width}, at the top and scrolled: search and both menus take a 44px tap, apart`, async () => {
      await renderWithDevice({
        route: PROBE,
        url: `/app/groups/${TEST_GROUP.id}/timeline`,
        frame: true,
        width,
        fixtures: [fx.note({ text: "Slept well" })],
      });
      await expect.element(userButton()).toBeVisible();
      for (const scrolled of [false, true]) {
        const expected = APP_HEADER_HEIGHT;
        if (scrolled) {
          document.body.style.minHeight = "4000px";
          window.scrollTo(0, 600);
          await expect.poll(() => window.scrollY).toBe(600);
        }
        await expect.poll(() => header().getBoundingClientRect().height).toBeCloseTo(expected, 0);

        const controls = [
          ["search", searchLink().element()],
          ["the group menu", groupButton().element()],
          ["the account menu", userButton().element()],
        ] as const;
        const areas = controls.map(([name, el]) => {
          const area = hitArea(el);
          expect(area.width, `${name}'s hit area is wide enough`).toBeGreaterThanOrEqual(TAP);
          expect(area.height, `${name}'s hit area is tall enough`).toBeGreaterThanOrEqual(TAP);
          // Taps just inside each corner of the 44px square reach the control.
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const reach = TAP / 2 - 1;
          for (const [dx, dy] of [
            [-reach, -reach],
            [reach, -reach],
            [-reach, reach],
            [reach, reach],
          ] as const)
            expect(reaches(el, cx + dx, cy + dy), `a tap at ${name}'s corner (${dx}, ${dy})`).toBe(true);
          // Inside the header, whatever its height.
          expect(area.top, `${name} inside the header`).toBeGreaterThanOrEqual(0);
          expect(area.bottom, `${name} inside the header`).toBeLessThanOrEqual(expected);
          return [name, area] as const;
        });
        areas.forEach(([a, first], i) =>
          areas
            .slice(i + 1)
            .forEach(([b, second]) => expect(intersects(first, second), `${a} and ${b} overlap`).toBe(false)),
        );

        // The header still fits on one line with no horizontal scroll.
        const viewport = document.documentElement.clientWidth;
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport);
        for (const [name, area] of areas) {
          expect(area.left, `${name} on screen`).toBeGreaterThanOrEqual(0);
          expect(area.right, `${name} on screen`).toBeLessThanOrEqual(viewport);
        }
        const tops = controls.map(([, el]) => {
          const r = el.getBoundingClientRect();
          return r.top + r.height / 2;
        });
        for (const top of tops)
          expect(Math.abs(top - expected / 2), "one line, centred").toBeLessThanOrEqual(2);
      }
    });
});

describe("the page's name in the bar", () => {
  afterEach(() => void vi.unstubAllEnvs());

  for (const width of [320, 390])
    test(`at ${width}: it stays put as changes wait, however many, and the badge keeps to its place`, async () => {
      const device = await renderWithDevice({
        route: {
          path: "/app/groups/:groupId/detail",
          module: {
            default: () => (
              <Page>
                <PageBack to="/app" label="Contacts" />
                <DetailHeader title="Example Regional Medical Center" />
                <div style={{ height: 3000 }} />
              </Page>
            ),
          },
        },
        url: `/app/groups/${TEST_GROUP.id}/detail`,
        frame: true,
        width,
        connected: true,
      });
      await expect.element(userButton()).toBeVisible();
      window.scrollTo(0, 800);
      const at = () =>
        header().querySelector("[data-bar-title]")?.getBoundingClientRect().toJSON() as unknown;
      await expect.poll(at).toBeDefined();
      const before = at();
      device.connect(false);
      await device.db.powersync.execute(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 120)
         INSERT INTO timeline_entry (id, group_id, kind, occurred_at, title)
         SELECT uuid(), ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional note' FROM n`,
        [TEST_GROUP.id],
      );
      await expect.element(page.getByRole("button", { name: /120/ })).toBeVisible();
      expect(at()).toEqual(before);
      const place = header().querySelector("[data-region=status]")!.getBoundingClientRect();
      const mark = header().querySelector("[data-sync-warning]")!.getBoundingClientRect();
      expect(mark.left).toBeGreaterThanOrEqual(place.left);
      expect(mark.right).toBeLessThanOrEqual(place.right);
    });

  test("with under 6rem for it there is none, and the bar stays as it is at the top; more room brings it", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    await renderWithDevice({
      route: {
        path: "/app/groups/:groupId/detail",
        module: {
          default: () => (
            <Page>
              <PageBack to="/app" label="Contacts" />
              <DetailHeader title="Dr. Example Person" />
              <div style={{ height: 3000 }} />
            </Page>
          ),
        },
      },
      url: `/app/groups/${TEST_GROUP.id}/detail`,
      frame: true,
      width: 320,
      connected: true,
    });
    await expect.poll(() => header().querySelector("[data-page-back]")).not.toBeNull();
    const back = () => header().querySelector("[data-page-back]")!.getBoundingClientRect().width;
    const atRest = back();
    const seen: Element[] = [];
    window.scrollTo(0, 800);
    await expect.poll(() => window.scrollY).toBe(800);
    for (let i = 0; i < 6; i++) {
      await new Promise(requestAnimationFrame);
      seen.push(...header().querySelectorAll("[data-bar-title]"));
    }
    expect(seen).toEqual([]);
    expect(back()).toBe(atRest);
    await page.viewport(600, 900);
    await expect
      .poll(() => header().querySelector("[data-bar-title]")?.textContent)
      .toBe("Dr. Example Person");
    await page.viewport(320, 900);
    await expect.poll(() => header().querySelector("[data-bar-title]")).toBeNull();
  });

  test("at 320 a long one is cut, clear of Back and the icons, which keep their places; the sync mark moves it not", async () => {
    const NAME = "Example Regional Medical Center, Outpatient Physical Therapy";
    const device = await renderWithDevice({
      route: {
        path: "/app/groups/:groupId/detail",
        module: {
          default: () => (
            <Page>
              <PageBack to="/app" label="Contacts" />
              <DetailHeader title={NAME} />
              <div style={{ height: 3000 }} />
            </Page>
          ),
        },
      },
      url: `/app/groups/${TEST_GROUP.id}/detail`,
      frame: true,
      width: 320,
      connected: true,
    });
    await expect.element(userButton()).toBeVisible();
    const box = (selector: string) => header().querySelector(selector)!.getBoundingClientRect();
    const fixed = () => ["search", "user"].map((region) => Math.round(box(`[data-region=${region}]`).left));
    const atRest = fixed();
    window.scrollTo(0, 800);
    await expect.poll(() => header().querySelector("[data-bar-title]")?.textContent).toBe(NAME);
    const name = header().querySelector("[data-bar-title]")!;
    expect(name.scrollWidth, "cut").toBeGreaterThan(name.clientWidth);
    expect(name.clientWidth, "some of it reads").toBeGreaterThan(80);
    expect(fixed()).toEqual(atRest);
    const place = name.getBoundingClientRect();
    expect(place.left).toBeGreaterThanOrEqual(box("[data-page-back]").right);
    expect(place.right).toBeLessThanOrEqual(box("[data-region=search]").left);
    const back = header().querySelector("[data-page-back]")!;
    expect(hitArea(back).width).toBeGreaterThanOrEqual(TAP);

    device.connect(false);
    await expect
      .poll(() => header().querySelector("[data-region=status] [role=status]:not(.sr-only)"))
      .not.toBeNull();
    const beside = name.getBoundingClientRect();
    expect([beside.left, beside.right]).toEqual([place.left, place.right]);
    expect(beside.right).toBeLessThanOrEqual(box("[data-region=status] [role=status]").left);
    expect(fixed()).toEqual(atRest);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  });
});

// B-1569: the sync badge ("Offline") sits right after the group menu, so its
// coming and going moves nothing else in the header, and it fits beside the
// menu at a phone's width without overflowing or covering search.

const badge = () => header().querySelector('[data-region="status"] [role="status"]:not(.sr-only)');

describe("the sync badge", () => {
  for (const width of [320, 640, 820, 1024])
    test(`at ${width}: going offline shows it right after the group menu; search, the links and the account menu stay put`, async () => {
      const device = await renderWithDevice({
        route: PROBE,
        url: `/app/groups/${TEST_GROUP.id}/timeline`,
        frame: true,
        width,
        connected: true,
        fixtures: [fx.note({ text: "Slept well" })],
      });
      await expect.element(userButton()).toBeVisible();
      expect(badge()).toBeNull();
      const fixed = () =>
        (
          [
            ["search", searchLink().element()],
            ["the account menu", userButton().element()],
            ...[...document.querySelectorAll(LINKS)].map((a) => [a.textContent?.trim() ?? "", a] as const),
          ] as [string, Element][]
        ).map(([name, el]) => {
          // Across, to the whole pixel: the header's line can settle a fraction of a pixel up or down.
          const r = el.getBoundingClientRect();
          return [
            name,
            { left: Math.round(r.left), right: Math.round(r.right), top: r.top, bottom: r.bottom },
          ] as const;
        });
      const before = fixed();
      if (width === 820) expect(worded(), "words at 820").toBe(true);

      device.connect(false);
      await expect.poll(badge).not.toBeNull();
      const shown = badge()!.getBoundingClientRect();
      const group = groupButton().element().getBoundingClientRect();
      expect(shown.left, "the badge after the group menu").toBeGreaterThanOrEqual(group.right);
      expect(shown.left - group.right, "the badge just after the group menu").toBeLessThanOrEqual(12);
      const after = fixed();
      expect(
        after.map(([name, { left, right }]) => [name, left, right]),
        "nothing else moved across",
      ).toEqual(before.map(([name, { left, right }]) => [name, left, right]));
      for (const [name, rect] of before) expect(intersects(shown, rect), `the badge and ${name}`).toBe(false);
      expect(shown.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    });
});
