import type { Fixture } from "../../../test/fixtures";
import type { MentionMember } from "~/lib/providers/mentionOptions";
import type { MentionAddResult, MentionKind } from "./useMentionPopup";

import { useEffect, useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as Y from "yjs";
import { renderWithDevice } from "../../../test/device";
import { entryWords } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { at, newId, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { useGroup } from "~/lib/app-shell/group";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { getSync } from "~/lib/sync";
import { directory, MARIA, PATEL } from "../../routes/app/groups/providers/providerWorld";
import { LiveNotesEditor } from "./LiveNotesEditor";
import { fromBase64, NOTE_FRAGMENT, toBase64 } from "@caretook/data/domain";

// A slow add from the `@` popup (the add row, or a "From <group>" copy,
// which share the path): the mention lands on the `@` that started it,
// wherever edits since have moved it, and nowhere else. Edits in between,
// a second popup and another device's typing leave it alone; if its `@`
// text is gone, nothing is inserted. Members: an editor given the group's
// members lists them after the providers and mentions them by user id; their
// chips follow the member list. The popup's other behaviour is
// entry/entryMentions.browser.test.tsx's.

const DOC = newId();
const MADE = "3f6a2c8e-41b7-4d95-9e0a-7c5b1d2e8f64";
/** The editor. */
const NOTES = () => getByCss(".ProseMirror");
/** The editor's text, or null before it's there. */
const notesText = () => NOTES().query()?.textContent ?? null;
const popupRows = () =>
  getByCss('[data-mention-popup] [role="option"]')
    .elements()
    .map((o) => o.firstElementChild?.textContent ?? "");
const mentions = () =>
  getByCss(".ProseMirror [data-mention]")
    .elements()
    .map((m) => (m as HTMLElement).dataset.mention);

/** Sets the editor's members (`Notes` given `members`), as a sync of the member list would. */
const memberList: { set: (members: readonly MentionMember[]) => void } = { set: () => {} };

function Notes({
  onAdd,
  onMention,
  members: initialMembers,
}: {
  onAdd: (name: string) => Promise<MentionAddResult>;
  onMention?: (id: string, kind: MentionKind) => void;
  members?: readonly MentionMember[];
}) {
  const { id, canWrite } = useGroup();
  const [db] = useState(getSync);
  const providers = useMentionProviders(id);
  const [members, set] = useState(initialMembers);
  useEffect(() => {
    memberList.set = set;
  }, []);
  return (
    <LiveNotesEditor
      label="Notes"
      db={db}
      documentId={DOC}
      owner={{ entryId: DOC }}
      groupId={id}
      canWrite={canWrite}
      initial={{ snapshot: null, updates: [] }}
      providers={providers}
      onAdd={onAdd}
      onMention={onMention}
      members={members}
    />
  );
}

/** An add that waits for the test: `finish()` writes it. */
const slowAdd = () => {
  let finish = () => {};
  const onAdd = vi.fn(() => new Promise<MentionAddResult>((r) => (finish = () => r({ ok: true, id: MADE }))));
  return { onAdd, finish: () => finish() };
};

const open = (onAdd: (name: string) => Promise<MentionAddResult>) =>
  renderWithDevice({
    element: <Notes onAdd={onAdd} />,
    url: `/app/groups/${TEST_GROUP.id}`,
    fixtures: [directory()],
  });

/** Type "Saw @Dr. Chen" and take the add row (the add then waits). */
const startAdd = async (onAdd: ReturnType<typeof slowAdd>["onAdd"]) => {
  await userEvent.click(NOTES());
  await userEvent.keyboard("Saw @Dr. Chen");
  await waitUntil(() => popupRows().length === 1, "the add row");
  expect(getByCss('[data-mention-popup] [role="option"]').element().hasAttribute("data-mention-add")).toBe(
    true,
  );
  expect(popupRows()[0]).toContain("Dr. Chen");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => onAdd.mock.calls).toEqual([["Dr. Chen"]]);
};

/** Another device's typing at the start of the first line, built on what this one has written. */
const typedElsewhere = async (device: Awaited<ReturnType<typeof open>>, words: string): Promise<Fixture> => {
  const doc = new Y.Doc();
  for (const { data } of await device.query<{ data: string }>(
    "SELECT data FROM note_update WHERE document_id = ?",
    [DOC],
  ))
    Y.applyUpdate(doc, fromBase64(data));
  const before = Y.encodeStateVector(doc);
  const line = doc.getXmlFragment(NOTE_FRAGMENT).get(0) as Y.XmlElement;
  (line.get(0) as Y.XmlText).insert(0, words);
  const id = newId();
  return {
    table: "note_update",
    id,
    row: {
      id,
      group_id: TEST_GROUP.id,
      document_id: DOC,
      data: toBase64(Y.encodeStateAsUpdate(doc, before)),
      created_at: at(),
      created_by: TEST_USER.id,
    },
  };
};

describe("a slow add from the @ popup", () => {
  test("typing elsewhere and a second popup meanwhile: the mention lands at the first @ only, and the second popup goes on", async () => {
    const { onAdd, finish } = slowAdd();
    await open(onAdd);
    await startAdd(onAdd);

    // Meanwhile: to the start of the line, some text, and a second `@`. The caret is
    // set directly: on macOS Playwright's Home scrolls and leaves it where it was.
    const line = NOTES().element().firstElementChild ?? NOTES().element();
    document.getSelection()?.collapse(line, 0);
    await userEvent.keyboard("Monday, @pa");
    await waitUntil(() => popupRows().includes("Dr. Samuel Patel"), "the second popup");
    finish();

    await waitUntil(() => mentions().length === 1, "the mention");
    expect(mentions()).toEqual([MADE]);
    await expect.poll(notesText).toBe("Monday, @paSaw Dr. Chen ");
    // The second popup is untouched, and the caret is still in it.
    expect(popupRows()).toContain("Dr. Samuel Patel");
    await userEvent.keyboard("tel{Enter}");
    await waitUntil(() => mentions().length === 2, "the second mention");
    expect(mentions()).toEqual([PATEL.id, MADE]);
    await expect.poll(notesText).toBe("Monday, Dr. Samuel Patel Saw Dr. Chen ");
  });

  test("another device's typing before the @ meanwhile: the mention still lands on it", async () => {
    const { onAdd, finish } = slowAdd();
    const device = await open(onAdd);
    await startAdd(onAdd);
    await userEvent.keyboard("{Escape}");
    await expect
      .poll(
        async () => (await device.query("SELECT id FROM note_update WHERE document_id = ?", [DOC])).length,
      )
      .toBeGreaterThan(0);
    await device.sync([await typedElsewhere(device, "Tuesday: ")]);
    await device.settle();
    await expect.poll(notesText).toBe("Tuesday: Saw @Dr. Chen");
    finish();

    await waitUntil(() => mentions().length === 1, "the mention");
    expect(mentions()).toEqual([MADE]);
    await expect.poll(notesText).toBe("Tuesday: Saw Dr. Chen ");
  });

  test("the @ text changed meanwhile: nothing is inserted (the provider was still added)", async () => {
    const { onAdd, finish } = slowAdd();
    const device = await open(onAdd);
    await startAdd(onAdd);
    await userEvent.keyboard("{Escape}{Backspace}{Backspace}{Backspace}{Backspace}Lee{Escape}");
    await expect.poll(notesText).toBe("Saw @Dr. Lee");
    finish();
    expect(await onAdd.mock.results[0]?.value).toEqual({ ok: true, id: MADE });
    // The add's answer has been handled (its await came first); whatever it would write has rendered.
    await device.settle();
    expect(mentions()).toEqual([]);
    expect(notesText()).toBe("Saw @Dr. Lee");
  });
});

describe("members in the @ popup", () => {
  const JUDY = { userId: "5d2e8a71-3c4b-4f69-9a10-8e7f6d5c4b3a", name: "Judy Reyes" };
  const OMAR = { userId: "a4c3b2d1-6e5f-4a7b-8c9d-0e1f2a3b4c5d", name: "Omar Haddad" };
  /** The popup's rows, each under its heading (null for this group's providers and the add row). */
  const sections = () =>
    getByCss('[data-mention-popup] [role="option"]')
      .elements()
      .filter((o) => !o.hasAttribute("data-mention-add"))
      .map((o) => {
        const group = o.closest('[role="group"]');
        const heading = group && document.getElementById(group.getAttribute("aria-labelledby") ?? "");
        return { heading: heading?.textContent ?? null, label: o.firstElementChild?.textContent ?? "" };
      });
  const chips = () =>
    getByCss(".ProseMirror [data-mention]")
      .elements()
      .map((m) => ({
        id: (m as HTMLElement).dataset.mention,
        text: m.textContent.trim(),
        gone: m.hasAttribute("data-mention-gone"),
        link: !!m.querySelector("a"),
      }));
  const MEMBERS = textOf(entryWords)("mentions.members");

  test("given members, they're listed after the matching providers; a pick mentions the member and says so; the chip follows the member list", async () => {
    const onMention = vi.fn();
    await renderWithDevice({
      element: <Notes onAdd={slowAdd().onAdd} onMention={onMention} members={[OMAR, JUDY]} />,
      url: `/app/groups/${TEST_GROUP.id}`,
      fixtures: [directory()],
    });
    await userEvent.click(NOTES());
    await userEvent.keyboard("@Rey");
    await waitUntil(() => sections().length === 2, "the matches");
    expect(sections()).toEqual([
      { heading: null, label: MARIA.row.name },
      { heading: MEMBERS, label: "Judy Reyes" },
    ]);

    await userEvent.keyboard("{Backspace}{Backspace}{Backspace}Ju");
    await waitUntil(() => sections().length === 1, "Judy alone");
    expect(sections()).toEqual([{ heading: MEMBERS, label: "Judy Reyes" }]);
    await userEvent.keyboard("{Enter}");
    await waitUntil(() => chips().length === 1, "the chip");
    expect(chips()).toEqual([{ id: JUDY.userId, text: "Judy Reyes", gone: false, link: false }]);
    expect(onMention.mock.calls).toEqual([[JUDY.userId, "member"]]);

    // Renamed: the chip reads her current name. Gone from the group: greyed.
    memberList.set([OMAR, { ...JUDY, name: "Judy Reyes-Park" }]);
    await expect.poll(() => chips()[0]?.text).toBe("Judy Reyes-Park");
    expect(chips()[0]?.gone).toBe(false);
    memberList.set([OMAR]);
    await expect.poll(() => chips()[0]?.gone).toBe(true);
    expect(chips()[0]?.link).toBe(false);
  });

  test("without members, no Members section", async () => {
    await renderWithDevice({
      element: <Notes onAdd={slowAdd().onAdd} />,
      url: `/app/groups/${TEST_GROUP.id}`,
      fixtures: [directory()],
    });
    await userEvent.click(NOTES());
    await userEvent.keyboard("@Rey");
    await waitUntil(() => sections().length > 0, "the matches");
    expect(sections()).toEqual([{ heading: null, label: MARIA.row.name }]);
  });
});
