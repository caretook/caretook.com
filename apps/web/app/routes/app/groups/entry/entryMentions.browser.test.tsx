import { entryProviderId } from "@caretook/data/schema";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as Y from "yjs";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo } from "../../../../../test/fixtures";
import {
  ALVAREZ,
  chips,
  CURRENT_NAMES,
  directory,
  entryUrl,
  GROUP,
  NOTES,
  PATEL,
  PROVIDER_ROUTES,
  LINDQVIST,
  secondGroup,
  providerUrl,
  WESTSIDE,
} from "../providers/providerWorld";
import { found, waitUntil } from "../../../../../test/found";
import { encodeNoteDoc, MENTION_NODE, NOTE_FRAGMENT } from "@caretook/data/domain";
import { entryWords } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { MENTION_WRITE_FAILED } from "./useEntryMentions";

// Mentions on the entry page, on the test device: typing `@` opens a popup
// of the group's providers that narrows as you type; arrows and Enter (or a
// tap) put a chip in the text, which links the provider to the entry as
// the With row does (a draft is saved first). A provider already linked
// stays one link; deleting the mention keeps the link. Writers' last row
// adds the typed name as a clinician and links it. Viewers get chips that
// open the provider's page, and no popup; an Easy helper the chips as
// text, and no popup either. Chips follow renames, and grey
// once a provider is deleted (or unknown here). The options' matching and
// order are mentionOptions.test.ts's; a mention reaching another device is
// live-notes's. The "Members" section writers also get (after the
// providers) is entryMemberMentions.browser.test.tsx's, so these read past it.

const NEW_NOTE = `/app/groups/${GROUP}/entries/new?kind=note`;
const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: PROVIDER_ROUTES, url, fixtures: [directory(), VISIT], ...options });
type Device = Awaited<ReturnType<typeof open>>;

const POPUP = () => document.querySelector<HTMLElement>("[data-mention-popup]");
const MEMBERS = textOf(entryWords)("mentions.members");
/** Whether a popup row sits under the "Members" heading (another test file's). */
const isMember = (o: Element) => {
  const group = o.closest('[role="group"]');
  return (
    !!group && document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent === MEMBERS
  );
};
/** Every row but the members'. */
const rows = () =>
  [...document.querySelectorAll<HTMLElement>('[data-mention-popup] [role="option"]')]
    .filter((o) => !isMember(o))
    .map((o) => o.firstElementChild!.textContent);
/** The providers offered (the add row and the members left out). */
const shown = () =>
  [...document.querySelectorAll<HTMLElement>('[data-mention-popup] [role="option"]:not([data-mention-add])')]
    .filter((o) => !isMember(o))
    .map((o) => o.firstElementChild!.textContent);
const highlighted = () =>
  document.querySelector<HTMLElement>('[data-mention-popup] [role="option"][aria-selected="true"]')
    ?.firstElementChild?.textContent ?? null;
const mentionChips = () =>
  [...document.querySelectorAll<HTMLElement>(".ProseMirror [data-mention]")].map((m) => ({
    id: m.dataset.mention!,
    text: m.textContent.trim(),
    href: m.querySelector("a")?.getAttribute("href") ?? null,
  }));
/** Whether the chip for `id` reads as gone (greyed). */
const isGone = (id: string) =>
  document.querySelector(`.ProseMirror [data-mention="${id}"]`)?.hasAttribute("data-mention-gone") ?? false;
const addRow = () =>
  document.querySelector<HTMLElement>('[data-mention-popup] [role="option"][data-mention-add]');
const linkedIds = async (device: Device, entryId: string) =>
  (
    await device.query<{ provider_id: string }>(
      "SELECT provider_id FROM timeline_entry_provider WHERE entry_id = ? ORDER BY provider_id",
      [entryId],
    )
  ).map((r) => r.provider_id);

/** The read `linkProvider` makes last: whether the pair is already linked. */
const IS_LINKED = "SELECT id FROM timeline_entry_provider WHERE id = ?";
/** The read it makes first: the entry to link. */
const LINKABLE = "SELECT id, group_id, kind FROM timeline_entry WHERE id = ? AND deleted_at IS NULL";

/**
 * The device's one-off reads from here on, so a test can wait for a
 * mention's link to finish (a pair already linked writes nothing a live
 * query would show).
 */
const watchReads = (device: Device) => {
  const getAll = vi.spyOn(device.db.powersync, "getAll");
  return {
    /** Resolves once the link has made its last read and that read has answered. */
    linkDone: async () => {
      await waitUntil(() => getAll.mock.calls.some(([sql]) => sql === IS_LINKED), "the link's last read");
      await Promise.allSettled(getAll.mock.results.map((r) => r.value as Promise<unknown>));
    },
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** Put the caret at the end of the text and type. */
const typeInNotes = async (text: string) => {
  await waitUntil(() => !!NOTES(), "the editor");
  await userEvent.click(await found(NOTES));
  await waitUntil(() => document.activeElement === NOTES(), "the editor focused");
  await userEvent.keyboard(text);
};

/** A document holding "Saw " and a mention of each provider (by the name it was typed with). */
const withMentions = (entryId: string, ...mentions: [provider: { id: string }, label: string][]) => {
  const doc = new Y.Doc();
  const p = new Y.XmlElement("paragraph");
  doc.getXmlFragment(NOTE_FRAGMENT).insert(0, [p]);
  mentions.forEach(([provider, label], i) => {
    const before = new Y.XmlText();
    const mention = new Y.XmlElement(MENTION_NODE);
    p.insert(i * 2, [before, mention]);
    before.insert(0, i === 0 ? "Saw " : " and ");
    mention.setAttribute("id", provider.id);
    mention.setAttribute("label", label);
    mention.setAttribute("mentionSuggestionChar", "@");
  });
  const text = mentions.map(([, label]) => `@${label}`).join(" and ");
  return fx.document({ ownerId: entryId, text: `Saw ${text}`, snapshot: encodeNoteDoc(doc) });
};

describe("mentions on the entry page", () => {
  test("@ opens the popup with the group's providers in display order; typing narrows it; Escape closes it", async () => {
    await open(entryUrl(VISIT.id));
    await typeInNotes("Called @");
    await waitUntil(() => shown().length > 0, "the popup");
    expect(shown()).toEqual([...CURRENT_NAMES, "Dr. Alan Whitford"]);
    expect(
      document
        .querySelector<HTMLElement>('[data-mention-popup] [role="listbox"]')
        ?.getAttribute("aria-label"),
    ).toBeTruthy();
    expect(highlighted()).toBe("Cornerstone Pharmacy");
    await expect
      .poll(() => NOTES()?.getAttribute("aria-activedescendant"))
      .toBe(
        document.querySelector<HTMLElement>('[data-mention-popup] [role="option"][aria-selected="true"]')!.id,
      );

    await userEvent.keyboard("card");
    await waitUntil(() => shown().length === 1, "the popup narrowed");
    expect(shown()).toEqual(["Dr. Samuel Patel"]);
    // The arrows move the highlight, wrapping around the add row.
    await expect.poll(highlighted).toBe("Dr. Samuel Patel");
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(highlighted).toBe('Add "card" as a provider');
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(highlighted).toBe("Dr. Samuel Patel");
    await userEvent.keyboard("{ArrowUp}");
    await expect.poll(highlighted).toBe('Add "card" as a provider');
    await userEvent.keyboard("zz");
    await waitUntil(() => !!POPUP()?.querySelector('[role="status"]'), "no match");
    // A writer's only option is then adding the typed name.
    expect(rows()).toEqual(['Add "cardzz" as a provider']);

    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !POPUP(), "the popup closed");
    expect(document.activeElement).toBe(NOTES());
    expect(NOTES()?.hasAttribute("aria-activedescendant")).toBe(false);
  });

  test("Enter picks: a chip with the provider's name, linked to the entry; the With row gains it", async () => {
    const device = await open(entryUrl(VISIT.id));
    await typeInNotes("Saw @patel");
    await waitUntil(() => shown().length === 1, "the match");
    await userEvent.keyboard("{Enter}");
    await waitUntil(() => mentionChips().length === 1, "the chip");
    expect(mentionChips()).toEqual([{ id: PATEL.id, text: "Dr. Samuel Patel", href: providerUrl(PATEL.id) }]);
    expect(POPUP()).toBeNull();
    await waitUntil(() => chips().length === 1, "the With chip");
    expect(chips()[0]).toMatchObject({ id: PATEL.id, text: "Dr. Samuel Patel" });
    expect(await linkedIds(device, VISIT.id)).toEqual([PATEL.id]);
    // The text goes on after the chip.
    await userEvent.keyboard("today");
    await expect.poll(() => NOTES()!.textContent).toBe("Saw Dr. Samuel Patel today");

    // Deleting the mention from the text keeps the link: "today", the space
    // after the chip, then the chip itself (Backspace turns it back into its
    // "@"), then the "@".
    await userEvent.keyboard("{Backspace}".repeat(7));
    await waitUntil(() => mentionChips().length === 0, "the chip gone");
    if (POPUP()) await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Backspace}");
    await expect.poll(() => NOTES()!.textContent.trim()).toBe("Saw");
    await device.settle();
    expect(await linkedIds(device, VISIT.id)).toEqual([PATEL.id]);
    expect(chips().map((c) => c.id)).toEqual([PATEL.id]);
  });

  test("a tap picks", async () => {
    const device = await open(entryUrl(VISIT.id));
    await typeInNotes("@westside");
    await waitUntil(() => shown().length === 2, "two matches");
    expect(shown()).toEqual(["Dr. Elena Alvarez", "Westside Family Medicine"]);

    const option = [...document.querySelectorAll<HTMLElement>('[data-mention-popup] [role="option"]')].find(
      (o) => o.firstElementChild?.textContent === "Dr. Elena Alvarez",
    )!;
    await userEvent.click(option);
    await waitUntil(() => mentionChips().length === 1, "the chip");
    expect(mentionChips()[0]?.id).toBe(ALVAREZ.id);
    await expect.poll(() => linkedIds(device, VISIT.id)).toEqual([ALVAREZ.id]);
  });

  test("a first-line mention in a new note saves the draft, then links it (the editor stays)", async () => {
    const device = await open(NEW_NOTE);
    await waitUntil(() => !!NOTES(), "the draft");
    const editor = NOTES();
    await typeInNotes("@alv");
    await waitUntil(() => shown().length === 1, "the match");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    const id = device.location().split("/").at(-1)!;
    await waitUntil(() => chips().length === 1, "the With chip");
    expect(NOTES()).toBe(editor);
    expect(mentionChips().map((m) => m.id)).toEqual([ALVAREZ.id]);
    const [entry] = await device.query<{ kind: string }>("SELECT kind FROM timeline_entry WHERE id = ?", [
      id,
    ]);
    expect(entry?.kind).toBe("note");
    expect(await linkedIds(device, id)).toEqual([ALVAREZ.id]);
  });

  test("mentioning a provider already linked makes no second link (nothing more to upload)", async () => {
    const device = await open(entryUrl(VISIT.id), {
      fixtures: [directory(), VISIT, fx.link(VISIT.id, PATEL.id)],
    });
    await waitUntil(() => chips().length === 1, "the With chip");
    await typeInNotes("@patel");
    await waitUntil(() => shown().length === 1, "the match (linked ones stay in)");
    const reads = watchReads(device);
    await userEvent.keyboard("{Enter}");
    await waitUntil(() => mentionChips().length === 1, "the chip");
    // The link runs on after the pick: wait for it, so it can't outlive the test's database.
    await reads.linkDone();
    await device.settle();
    expect(await linkedIds(device, VISIT.id)).toEqual([PATEL.id]);
    const link = entryProviderId(VISIT.id, PATEL.id);
    expect((await device.queued()).filter((w) => w.id === link)).toEqual([]);
    expect(chips().length).toBe(1);
  });

  test("leaving while the link is in flight: the database closing under it leaves no unhandled rejection", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => {
      unhandled.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener("unhandledrejection", onUnhandled);
    try {
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const device = await open(entryUrl(VISIT.id));
      // Hold the link at its first read until the screen is gone and its database closed (a sign-out mid-link).
      const { powersync } = device.db;
      const getAll = powersync.getAll.bind(powersync);
      let reached = false;
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      vi.spyOn(powersync, "getAll").mockImplementation((async (sql: string, params?: unknown[]) => {
        if (sql === LINKABLE) {
          reached = true;
          await held;
        }
        return getAll(sql, params);
      }) as typeof getAll);

      await typeInNotes("@patel");
      await waitUntil(() => shown().length === 1, "the match");
      await userEvent.keyboard("{Enter}");
      await waitUntil(() => reached, "the link started");
      await device.screen.unmount();
      await powersync.close();
      release();

      const failedLink = () =>
        logged.mock.calls.some(([message]) => message === MENTION_WRITE_FAILED.provider);
      await waitUntil(() => failedLink() || unhandled.length > 0, "the link to fail");
      // A rejection left unhandled is reported in a later task: give it a frame.
      await new Promise(requestAnimationFrame);
      expect(unhandled).toEqual([]);
      expect(failedLink()).toBe(true);
    } finally {
      window.removeEventListener("unhandledrejection", onUnhandled);
    }
  });

  test("a viewer sees mentions as links to the provider's page, with the current name, and gets no popup", async () => {
    const SEEN = fx.event({ title: "Checkup", occurredAt: hoursAgo(4) });
    const device = await open(entryUrl(SEEN.id), {
      role: "viewer",
      fixtures: [directory(), SEEN, withMentions(SEEN.id, [WESTSIDE, "Westside Clinic"])],
    });
    await waitUntil(() => mentionChips().length === 1, "the chip");
    // Typed as "Westside Clinic": the chip shows the provider's name now
    // (once the directory has answered, so poll rather than read once).
    await expect
      .poll(mentionChips)
      .toEqual([{ id: WESTSIDE.id, text: "Westside Family Medicine", href: providerUrl(WESTSIDE.id) }]);
    await expect.poll(() => NOTES()?.getAttribute("contenteditable")).toBe("false");
    // On the text before the chip: a viewer's note is one line tall, so its middle is the chip's link.
    await userEvent.click(await found(NOTES), { position: { x: 4, y: 8 } });
    await userEvent.keyboard("@");
    await device.settle();
    expect(POPUP()).toBeNull();
    expect(device.location()).toBe(entryUrl(SEEN.id));

    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>(".ProseMirror [data-mention] a")),
    );
    await expect.poll(() => device.location()).toBe(providerUrl(WESTSIDE.id));
  });

  test("an Easy helper sees a live provider's chip as live, as text, and a deleted one's greyed, with no popup", async () => {
    const device = await open(entryUrl(VISIT.id), {
      role: "easy_helper",
      fixtures: [directory(), VISIT, withMentions(VISIT.id, [WESTSIDE, "Westside Clinic"], [PATEL, "Patel"])],
    });
    const gone = () => mentionChips().map((c) => isGone(c.id));
    await expect.poll(mentionChips).toEqual([
      { id: WESTSIDE.id, text: "Westside Family Medicine", href: null },
      { id: PATEL.id, text: "Dr. Samuel Patel", href: null },
    ]);
    expect(gone()).toEqual([false, false]);
    await device.sync({ ...PATEL, row: { ...PATEL.row, deleted_at: hoursAgo(1) } });
    await expect.poll(gone).toEqual([false, true]);

    await typeInNotes(" @We");
    await device.settle();
    expect(POPUP()).toBeNull();
  });

  test("the add row: last, for a name nobody has; Enter adds a clinician, links it and puts in its chip; none for a name the group has", async () => {
    const device = await open(entryUrl(VISIT.id));
    await typeInNotes("Saw @Dr. Sam");
    // Spaces are part of the name; a partial match stays above the add row.
    await waitUntil(() => rows().length === 2, "the match and the add row");
    expect(rows()).toEqual(["Dr. Samuel Patel", 'Add "Dr. Sam" as a provider']);
    await userEvent.keyboard("{Backspace}{Backspace}{Backspace}Chen");
    await waitUntil(() => rows().length === 1, "only the add row");
    expect(rows()).toEqual(['Add "Dr. Chen" as a provider']);
    expect(highlighted()).toBe('Add "Dr. Chen" as a provider');
    expect(addRow()).not.toBeNull();
    await userEvent.keyboard("{Enter}");

    await waitUntil(() => mentionChips().length === 1, "the chip");
    const [made] = await device.query<{ id: string; type: string; group_id: string }>(
      "SELECT id, type, group_id FROM provider WHERE name = ?",
      ["Dr. Chen"],
    );
    expect(made).toMatchObject({ type: "clinician", group_id: GROUP });
    await expect
      .poll(mentionChips)
      .toEqual([{ id: made!.id, text: "Dr. Chen", href: providerUrl(made!.id) }]);
    await waitUntil(() => chips().length === 1, "the With chip");
    expect(chips()[0]).toMatchObject({ id: made!.id, text: "Dr. Chen" });
    expect(await linkedIds(device, VISIT.id)).toEqual([made!.id]);
    // One transaction: the provider uploads before its link.
    const queued = (await device.queued()).map((w) => w.type);
    expect(queued.indexOf("provider")).toBeGreaterThanOrEqual(0);
    expect(queued.indexOf("provider")).toBeLessThan(queued.indexOf("timeline_entry_provider"));
    expect(POPUP()).toBeNull();

    // No add row for a name already in the group (case ignored), and the
    // popup closes once the text reads on.
    await userEvent.keyboard("@maria reyes");
    await waitUntil(() => shown().length === 1, "the match");
    expect(shown()).toEqual(["Maria Reyes"]);
    expect(addRow()).toBeNull();
    // "Mom" matches nobody: two words could be a new name, a third is just text.
    await userEvent.keyboard("{Escape} and @Mom");
    await waitUntil(() => rows().length === 1, "the add row");
    expect(rows()).toEqual(['Add "Mom" as a provider']);
    await userEvent.keyboard(" said");
    await waitUntil(() => rows()[0] === 'Add "Mom said" as a provider', "two words");
    await userEvent.keyboard(" to");
    await waitUntil(() => !POPUP(), "the popup closed");
  });

  test("chips follow the provider: renamed as it syncs in, greyed text once deleted; an unknown one keeps its typed name, greyed", async () => {
    const STRANGER = { id: "0b6f3c1e-9d2a-4e7b-8c15-3a4d5e6f7a80" };
    const device = await open(entryUrl(VISIT.id), {
      fixtures: [
        directory(),
        VISIT,
        withMentions(VISIT.id, [PATEL, "Dr. Samuel Patel"], [STRANGER, "Dr. Nobody Here"]),
      ],
    });
    const stranger = { id: STRANGER.id, text: "Dr. Nobody Here", href: null };
    await waitUntil(() => mentionChips().length === 2, "the chips");
    await expect
      .poll(mentionChips)
      .toEqual([{ id: PATEL.id, text: "Dr. Samuel Patel", href: providerUrl(PATEL.id) }, stranger]);

    const renamed = { ...PATEL, row: { ...PATEL.row, name: "Dr. Sam Patel-Okoro" } };
    await device.sync(renamed);
    await expect.poll(() => mentionChips()[0]?.text).toBe("Dr. Sam Patel-Okoro");
    expect(mentionChips()[0]?.href).toBe(providerUrl(PATEL.id));

    await device.sync({ ...renamed, row: { ...renamed.row, deleted_at: hoursAgo(1) } });
    await expect.poll(() => mentionChips()[0]?.href).toBeNull();
    expect(mentionChips()).toEqual([{ id: PATEL.id, text: "Dr. Sam Patel-Okoro", href: null }, stranger]);
  });
});

describe("other groups' providers in the popup", () => {
  /** The other groups' headings ("Members" left out). */
  const headings = () =>
    [...document.querySelectorAll<HTMLElement>("[data-mention-popup] [data-mention-heading]")]
      .map((h) => h.textContent)
      .filter((h) => h !== MEMBERS);
  /** The rows under "From <group>": the group's `role="group"`, named by its heading. */
  const fromRows = () =>
    [...document.querySelectorAll<HTMLElement>('[data-mention-popup] [role="group"]')]
      .map((g) => ({
        name: document.getElementById(g.getAttribute("aria-labelledby") ?? "")?.textContent ?? null,
        rows: [...g.querySelectorAll('[role="option"]')].map((o) => o.firstElementChild?.textContent),
      }))
      .filter((g) => g.name !== MEMBERS);
  const copyOf = async (device: Device) =>
    (
      await device.query<{ id: string }>("SELECT id FROM provider WHERE group_id = ? AND name = ?", [
        GROUP,
        LINDQVIST.row.name,
      ])
    )[0];

  test("on an entry: none until something is typed; then “From Lou Lindqvist” before the add row; Enter copies the provider here, links the copy and puts in its chip", async () => {
    const device = await open(entryUrl(VISIT.id), { fixtures: [directory(), VISIT, secondGroup()] });
    await typeInNotes("Saw @");
    await waitUntil(() => shown().length > 0, "the popup");
    expect(headings()).toEqual([]);

    await userEvent.keyboard("lind");
    await waitUntil(() => headings().length === 1, "the other group's section");
    expect(fromRows()).toEqual([{ name: "From Lou Lindqvist", rows: ["Dr. Grace Lindqvist"] }]);
    expect(rows()).toEqual(["Dr. Grace Lindqvist", 'Add "lind" as a provider']);
    await expect.poll(() => POPUP()?.querySelector('[role="status"]')).toBeNull();
    expect(highlighted()).toBe("Dr. Grace Lindqvist");
    await userEvent.keyboard("{Enter}");

    await waitUntil(() => mentionChips().length === 1, "the chip");
    const copy = await copyOf(device);
    expect(copy && copy.id).not.toBe(LINDQVIST.id);
    await expect
      .poll(mentionChips)
      .toEqual([{ id: copy!.id, text: "Dr. Grace Lindqvist", href: providerUrl(copy!.id) }]);
    await waitUntil(() => chips().length === 1, "the With chip");
    expect(chips()[0]).toMatchObject({ id: copy!.id, text: "Dr. Grace Lindqvist" });
    expect(await linkedIds(device, VISIT.id)).toEqual([copy!.id]);
    expect(POPUP()).toBeNull();
  });

  test("on another document (a provider's notes): the pick copies the provider here and mentions the copy, linking nothing", async () => {
    const device = await open(providerUrl(PATEL.id), { fixtures: [directory(), VISIT, secondGroup()] });
    await typeInNotes("Ask @audio");
    await waitUntil(() => headings().length === 1, "the other group's section");
    await userEvent.click(
      await found(() =>
        [...document.querySelectorAll<HTMLElement>('[data-mention-popup] [role="option"]')].find(
          (o) => o.firstElementChild?.textContent === "Dr. Grace Lindqvist",
        ),
      ),
    );
    await waitUntil(() => mentionChips().length === 1, "the chip");
    const copy = await copyOf(device);
    // The chip links once the page's live list has the copy.
    await expect
      .poll(mentionChips)
      .toEqual([{ id: copy!.id, text: "Dr. Grace Lindqvist", href: providerUrl(copy!.id) }]);
    expect(
      await device.query("SELECT id FROM timeline_entry_provider WHERE provider_id = ?", [copy?.id]),
    ).toEqual([]);
  });
});
