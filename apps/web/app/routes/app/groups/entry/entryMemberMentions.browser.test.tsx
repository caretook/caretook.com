import { encodeNoteDoc, MENTION_NODE, NOTE_FRAGMENT } from "@caretook/data/domain";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as Y from "yjs";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, fx, hoursAgo } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { directory, entryUrl, NOTES, PATEL, PROVIDER_ROUTES } from "../providers/providerWorld";
import { MENTION_WRITE_FAILED } from "./useEntryMentions";

// A member mentioned in an event's or a note's text, on the test device: the
// pick adds them to the entry as Going (an event's) or With, as the With
// picker does; once, however often they're mentioned, and in neither when a
// row of theirs already reads as it. Deleting the mention keeps them. A
// provider's mention still links the provider. A viewer or an Easy helper
// gets no popup, and a current member's chip still shows their name. The popup's member rows are
// useMentionPopup's; who may add whom is linkMember's.

const JUDY_NAME = "Judy Okafor";
const JUDY = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c71", name: JUDY_NAME });
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAgo(-24) });
const NOTE = fx.note({ text: "Quiet morning", occurredAt: hoursAgo(4) });

/** The read the member's add makes first: whether a row of theirs is already there. */
const THEIR_ROWS = "SELECT role FROM timeline_entry_member WHERE entry_id = ? AND user_id = ? ORDER BY id";

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: PROVIDER_ROUTES, url, fixtures: [directory(), JUDY, VISIT, NOTE], ...options });
type Device = Awaited<ReturnType<typeof open>>;

/** A document reading "<label> drove" for each mention, the label a mention of its id. */
const mentioning = (entryId: string, ...mentions: (readonly [id: string, label: string])[]) => {
  const doc = new Y.Doc();
  const p = new Y.XmlElement("paragraph");
  doc.getXmlFragment(NOTE_FRAGMENT).insert(0, [p]);
  mentions.forEach(([id, label], i) => {
    const mention = new Y.XmlElement(MENTION_NODE);
    const after = new Y.XmlText();
    p.insert(i * 2, [mention, after]);
    mention.setAttribute("id", id);
    mention.setAttribute("label", label);
    mention.setAttribute("mentionSuggestionChar", "@");
    after.insert(0, " drove ");
  });
  const text = mentions.map(([, label]) => `@${label} drove`).join(" ");
  return fx.document({ ownerId: entryId, text, snapshot: encodeNoteDoc(doc) });
};

const POPUP = () => document.querySelector<HTMLElement>("[data-mention-popup]");
const highlighted = () =>
  document.querySelector<HTMLElement>('[data-mention-popup] [role="option"][aria-selected="true"]')
    ?.firstElementChild?.textContent ?? null;
const mentionChips = () =>
  [...document.querySelectorAll<HTMLElement>(".ProseMirror [data-mention]")].map((m) => ({
    id: m.dataset.mention!,
    gone: m.hasAttribute("data-mention-gone"),
    text: m.textContent.trim(),
  }));
const people = async (device: Device, entryId: string) =>
  device.query<{ role: string; user_id: string | null }>(
    "SELECT role, user_id FROM timeline_entry_member WHERE entry_id = ? ORDER BY role",
    [entryId],
  );

const typeInNotes = async (text: string) => {
  await waitUntil(() => !!NOTES(), "the editor");
  await userEvent.click(await found(NOTES));
  await waitUntil(() => document.activeElement === NOTES(), "the editor focused");
  await userEvent.keyboard(text);
};

/** Types `@Ju` and picks Judy with Enter. */
const mentionJudy = async () => {
  await userEvent.keyboard("@Ju");
  await expect.poll(highlighted).toBe(JUDY_NAME);
  await userEvent.keyboard("{Enter}");
  await waitUntil(() => !POPUP(), "the popup closed");
};

/** Counts the member adds that have made their first read, and waits for those reads to answer. */
const watchAdds = (device: Device) => {
  const getAll = vi.spyOn(device.db.powersync, "getAll");
  return async (count: number) => {
    await waitUntil(
      () => getAll.mock.calls.filter(([sql]) => sql === THEIR_ROWS).length >= count,
      "the member's add",
    );
    await Promise.allSettled(getAll.mock.results.map((r) => r.value as Promise<unknown>));
    await device.settle();
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("mentioning a member on the entry page", () => {
  test("on an event, picking Judy adds her as Going", async () => {
    const device = await open(entryUrl(VISIT.id));
    await typeInNotes("Ride with ");
    await mentionJudy();
    await expect.poll(() => people(device, VISIT.id)).toEqual([{ role: "going", user_id: JUDY.id }]);
    expect(mentionChips()).toEqual([{ id: JUDY.id, gone: false, text: JUDY_NAME }]);
  });

  test("on a note, picking Judy adds her as With", async () => {
    const device = await open(entryUrl(NOTE.id));
    await typeInNotes(" ");
    await mentionJudy();
    await expect.poll(() => people(device, NOTE.id)).toEqual([{ role: "with", user_id: JUDY.id }]);
  });

  test("a second mention adds no second row, and deleting the chips keeps her", async () => {
    const device = await open(entryUrl(VISIT.id));
    const added = watchAdds(device);
    await typeInNotes("Ride with ");
    await mentionJudy();
    await expect.poll(() => people(device, VISIT.id)).toEqual([{ role: "going", user_id: JUDY.id }]);
    await userEvent.keyboard(" and ");
    await mentionJudy();
    await added(2);
    expect(mentionChips().map((m) => m.id)).toEqual([JUDY.id, JUDY.id]);
    expect(await people(device, VISIT.id)).toEqual([{ role: "going", user_id: JUDY.id }]);

    // Backspace turns a chip back into its "@" text: select the whole text and delete it.
    window.getSelection()!.selectAllChildren(NOTES()!);
    await userEvent.keyboard("{Backspace}");
    await waitUntil(() => mentionChips().length === 0, "the chips gone");
    await device.settle();
    expect(await people(device, VISIT.id)).toEqual([{ role: "going", user_id: JUDY.id }]);
  });

  test("on an event she's With on (read as Going), a mention adds no Going row", async () => {
    const device = await open(entryUrl(VISIT.id), {
      fixtures: [directory(), JUDY, VISIT, entryMember(VISIT.id, "with", { userId: JUDY.id })],
    });
    const added = watchAdds(device);
    await typeInNotes("Ride with ");
    await mentionJudy();
    await added(1);
    expect(await people(device, VISIT.id)).toEqual([{ role: "with", user_id: JUDY.id }]);
  });

  test("an add that throws logs a member's failure, not a provider's", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const device = await open(entryUrl(VISIT.id));
    const { powersync } = device.db;
    const getAll = powersync.getAll.bind(powersync);
    vi.spyOn(powersync, "getAll").mockImplementation((async (sql: string, params?: unknown[]) => {
      if (sql === THEIR_ROWS) throw new Error("disk error");
      return getAll(sql, params);
    }) as typeof getAll);
    await typeInNotes("Ride with ");
    await mentionJudy();
    const messages = () => logged.mock.calls.map(([message]) => message as unknown);
    await waitUntil(() => messages().includes(MENTION_WRITE_FAILED.member), "the add's failure logged");
    expect(messages()).not.toContain(MENTION_WRITE_FAILED.provider);
  });

  test("a provider's mention still links the provider and adds no one", async () => {
    const device = await open(entryUrl(VISIT.id));
    await typeInNotes("Saw @patel");
    await expect.poll(highlighted).toBe("Dr. Samuel Patel");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(async () =>
        (
          await device.query<{ provider_id: string }>(
            "SELECT provider_id FROM timeline_entry_provider WHERE entry_id = ?",
            [VISIT.id],
          )
        ).map((r) => r.provider_id),
      )
      .toEqual([PATEL.id]);
    expect(await people(device, VISIT.id)).toEqual([]);
  });

  test("a viewer gets no popup, and Judy's chip shows her name", async () => {
    const SEEN = fx.note({ text: "@Judy Okafor drove", occurredAt: hoursAgo(4) });
    const device = await open(entryUrl(SEEN.id), {
      role: "viewer",
      fixtures: [directory(), JUDY, SEEN, mentioning(SEEN.id, [JUDY.id, "Judy"])],
    });
    await expect.poll(mentionChips).toEqual([{ id: JUDY.id, gone: false, text: JUDY_NAME }]);
    await userEvent.click(await found(NOTES));
    await userEvent.keyboard("@Ju");
    await device.settle();
    expect(POPUP()).toBeNull();
  });

  test("an Easy helper sees Judy's chip as a member and a former member's greyed, with no popup", async () => {
    const LEFT = fx.user({ id: "3b8f6d21-9c4e-4a7b-b2d0-5e1f8a9c6d34", name: "Remy Castillo" });
    const device = await open(entryUrl(NOTE.id), {
      role: "easy_helper",
      fixtures: [directory(), JUDY, LEFT, NOTE, mentioning(NOTE.id, [JUDY.id, "Judy"], [LEFT.id, "Remy"])],
    });
    await expect.poll(mentionChips).toEqual([
      { id: JUDY.id, gone: false, text: JUDY_NAME },
      { id: LEFT.id, gone: true, text: "Remy" },
    ]);
    await typeInNotes(" @Ju");
    await device.settle();
    expect(POPUP()).toBeNull();
  });
});
