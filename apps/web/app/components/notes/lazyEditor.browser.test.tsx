import type { LiveNotesEditorHandle } from "./LiveNotesEditor";
import type * as Editor from "./LiveNotesEditor";

import { encodeNoteDoc, noteDocFromText } from "@caretook/data/domain";
import { entryWords } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { textOf } from "~/lib/i18n/text";
import { getSync } from "~/lib/sync";
import { renderWithDevice } from "../../../test/device";
import { newId, TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { LiveNotesEditor } from "./index";

// The editor on demand: until its code arrives, the note's text shows
// read-only in the editor's look (the box for a writer; for a viewer the
// plain text, or "No text yet"), and takes no typing; then the editor shows
// the same text and takes typing, and a focus asked for meanwhile lands in it.
// The editor's module is held back once for the whole file (a module loads once).

/** Holds the editor's code back until `open()`. */
const gate = vi.hoisted(() => {
  let open = () => {};
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open: () => open() };
});
vi.mock("./LiveNotesEditor", async () => {
  const original = await vi.importActual<typeof Editor>("./LiveNotesEditor");
  await gate.wait;
  return original;
});

const EMPTY_TEXT = textOf(entryWords)("editor.empty");
const WORDS = "Slept through the night";
const filled = { snapshot: encodeNoteDoc(noteDocFromText(WORDS)), updates: [] };
const blank = { snapshot: null, updates: [] };

/** Two empty boxes a writer types in: one on a page that offers full screen, one on a page that doesn't. */
const EMPTY = ["tall", "short"] as const;
const box = (name: string) => document.querySelector<HTMLElement>(`[data-editor="${name}"]`);
const editorIn = (name: string) => box(name)?.querySelector<HTMLElement>(".ProseMirror") ?? null;

/** The handle of the writer's editor, for a `focus()` before its code is in. */
const writer: { handle: LiveNotesEditorHandle | null } = { handle: null };

function Notes() {
  const [db] = useState(getSync);
  const [ids] = useState(() => ({ writer: newId(), viewer: newId(), tall: newId(), short: newId() }));
  const ref = useRef<LiveNotesEditorHandle>(null);
  useEffect(() => {
    writer.handle = ref.current;
  }, []);
  const shared = { db, groupId: TEST_GROUP.id };
  return (
    <>
      <div data-editor="writer">
        <LiveNotesEditor
          ref={ref}
          label="Night notes"
          {...shared}
          documentId={ids.writer}
          owner={{ entryId: ids.writer }}
          canWrite
          initial={filled}
        />
      </div>
      <div data-editor="viewer">
        <LiveNotesEditor
          label="Day notes"
          {...shared}
          documentId={ids.viewer}
          owner={{ entryId: ids.viewer }}
          canWrite={false}
          initial={blank}
        />
      </div>
      {EMPTY.map((name) => (
        <div key={name} data-editor={name}>
          <LiveNotesEditor
            label={name}
            {...shared}
            documentId={ids[name]}
            owner={{ entryId: ids[name] }}
            canWrite
            initial={blank}
            fullScreen={name === "tall" ? { title: "Checkup" } : undefined}
          />
        </div>
      ))}
    </>
  );
}

test("a note shows read-only before its editor arrives, then the editor takes typing and the focus asked for", async () => {
  await renderWithDevice({ element: <Notes />, url: `/app/groups/${TEST_GROUP.id}` });

  // Held back: the writer's text in a read-only box, named as the editor; the viewer's empty line.
  const preview = await found(() =>
    box("writer")?.querySelector<HTMLElement>("[data-note-preview] [role=textbox]"),
  );
  expect(preview.textContent).toBe(WORDS);
  expect(preview.getAttribute("aria-label")).toBe("Night notes");
  expect(preview.getAttribute("aria-readonly")).toBe("true");
  expect(box("viewer")?.textContent).toBe(EMPTY_TEXT);
  expect(editorIn("writer")).toBeNull();

  // An empty box is shorter where there's no full screen, and the editor takes its preview's room.
  const height = (name: string) => box(name)?.getBoundingClientRect().height ?? 0;
  const [tall, short] = [height("tall"), height("short")];
  expect(short).toBeGreaterThan(0);
  expect(short).toBeLessThan(tall);

  // Nothing is typed into it.
  await userEvent.click(preview);
  await userEvent.keyboard("zz");
  expect(preview.textContent).toBe(WORDS);
  expect(preview.isContentEditable).toBe(false);

  // A focus asked for now waits for the editor.
  writer.handle?.focus();
  gate.open();

  const editor = await found(() => editorIn("writer"));
  await waitUntil(() => editor.textContent === WORDS, "the editor's text");
  await waitUntil(() => document.activeElement === editor, "the editor focused");
  expect(box("writer")?.querySelector("[data-note-preview]")).toBeNull();
  await waitUntil(() => EMPTY.every((name) => editorIn(name)), "the empty editors");
  expect(Math.abs(height("tall") - tall)).toBeLessThan(2);
  expect(Math.abs(height("short") - short)).toBeLessThan(2);
  await waitUntil(
    () => box("viewer")?.querySelector("[data-note-empty]")?.textContent === EMPTY_TEXT,
    "the viewer's empty line",
  );

  await userEvent.keyboard(" and woke rested");
  await waitUntil(() => editor.textContent?.includes("woke rested"), "the typed text");
  expect(editor.textContent).not.toContain("zz");
});
