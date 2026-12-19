import { renderWithDevice } from "../../../../../../test/device";
import type { DeviceRoute } from "../../../../../../test/device";
import { fx, TEST_GROUP, at, hoursAgo, newId, TEST_USER } from "../../../../../../test/fixtures";
import type { GroupRole } from "../../../../../../test/fixtures";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../../profile/documentsWorld";
import type { SeededDocument } from "../../profile/documentsWorld";
import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { apiCalls } from "../../../../../../test/api";
import { found } from "../../../../../../test/found";
import * as entryRoute from "../route";
import * as fileRoute from "./view/route";
import type { ActionResult } from "~/lib/core/api";
import { useFetcher } from "react-router";
import { textOf } from "~/lib/i18n/text";

describe("entry file disturbing", () => {
  // The disturbing mark in an opened file: a writer marks a photo with a reason,
  // and the warning with that reason stands in for the picture until Show;
  // clearing the mark shows the picture, and Undo puts the mark back. A viewer
  // sees the warning but no mark control; a PDF has none. Fictional drawn images
  // only, on the stand-in server and store.

  const G = "/app/groups/:groupId";
  const ROUTES: DeviceRoute[] = [
    { path: `${G}/entries/:entryId`, module: entryRoute },
    { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
  ];
  const NOTE = fx.note({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb031",
    title: "Dressing change",
    text: "Healing slowly.",
    occurredAt: at(),
  });
  const PHOTO = {
    id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f51",
    kind: "entry",
    entryId: NOTE.id,
    name: "Wound photo",
  } as const satisfies SeededDocument;
  const REASON = "Open wound";
  const MARKED = { ...PHOTO, disturbingReason: REASON } as const satisfies SeededDocument;
  const PDF = {
    id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f52",
    kind: "entry",
    entryId: NOTE.id,
    name: "Discharge summary",
    mime: "application/pdf",
  } as const satisfies SeededDocument;

  const text = profilePages.text.documents.disturbing;
  const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
  const image = () => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]") ?? null;
  const warning = () => sheet()?.querySelector("[data-disturbing-warning]") ?? null;
  const markControl = () => sheet()?.querySelector("[data-disturbing-mark]") ?? null;
  const reasonShown = () => warning()?.querySelector("[data-disturbing-reason]")?.textContent ?? null;

  const openFile = async (seed: SeededDocument, role: GroupRole = "owner") => {
    const store = newDocumentStore();
    store.documents.push(await sealDocument(store, seed));
    let push = async () => {};
    const device = await renderWithDevice({
      route: ROUTES,
      url: appUrls.entryFile(TEST_GROUP.id, NOTE.id, seed.id!),
      role,
      connected: true,
      fixtures: [NOTE, documentRows(store, role)],
      api: apiCalls().record(documentHandlers(store, role, () => push())),
    });
    push = () => device.sync(documentRows(store, role));
    await found(sheet);
    return { store };
  };

  const show = async () => {
    await userEvent.click(page.getByRole("button", { name: text.show }));
    const img = await found(image);
    await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
    expect(warning()).toBeNull();
  };

  describe("the disturbing mark on an opened file", () => {
    test("a writer marks a photo with a reason; the warning stands in for it until Show", async () => {
      const { store } = await openFile(PHOTO);
      await found(image);
      await userEvent.click(page.getByRole("button", { name: text.mark }));
      await userEvent.type(
        await found(() => sheet()?.querySelector("[data-disturbing-reason-input]")),
        REASON,
      );
      await userEvent.click(page.getByRole("button", { name: text.save }));

      await expect.poll(reasonShown).toBe(REASON);
      expect(image()).toBeNull();
      expect(store.documents[0]?.disturbingReason).toBe(REASON);
      await show();
    });

    test("clearing the mark shows the picture, and Undo puts the mark back", async () => {
      const { store } = await openFile(MARKED);
      await found(warning);
      await userEvent.click(page.getByRole("button", { name: "Remove disturbing mark" }));
      await expect.poll(warning).toBeNull();
      await found(image);
      expect(store.documents[0]?.disturbingReason).toBeNull();

      await userEvent.click(
        page.getByRole("alertdialog", { name: /^Saved:/ }).getByRole("button", { name: "Undo" }),
      );
      await expect.poll(reasonShown).toBe(REASON);
      expect(image()).toBeNull();
      expect(store.documents[0]?.disturbingReason).toBe(REASON);
    });

    test("a viewer sees the warning and Show on a marked photo, but no mark control", async () => {
      await openFile(MARKED, "viewer");
      await expect.poll(reasonShown).toBe(REASON);
      expect(markControl()).toBeNull();
      await show();
    });

    test("a PDF offers no mark control", async () => {
      await openFile(PDF);
      await found(() => sheet()?.querySelector("[data-open-document]"));
      expect(markControl()).toBeNull();
      expect(sheet()?.querySelector("[data-remove-document]")).not.toBeNull();
    });
  });
});

describe("entry file remove rule", () => {
  // The entry file sheet's action removes a file only for whoever may change
  // the entry, whatever posts to it: an Easy helper's post on another's note is
  // refused as a missing file is, and never reaches the server; on their own
  // note it removes. A writer's post on a rescheduled event's file is refused
  // too. The sheet hides Remove from the refused, so a stand-in
  // screen posts the remove as the sheet does. Fictional data only.

  const MY_NOTE = fx.note({ id: newId(), title: "My note", text: "Rash on the arm.", occurredAt: at() });
  const THEIR_NOTE = fx.note({
    id: newId(),
    title: "Their note",
    text: "Slept well.",
    occurredAt: at(),
    createdBy: newId(),
  });
  const MOVED_TO = fx.event({ id: newId(), title: "Dermatology visit", occurredAt: at() });
  const MOVED = fx.event({
    id: newId(),
    title: "Dermatology visit",
    occurredAt: hoursAgo(24),
    rescheduledTo: MOVED_TO.id,
    cancelledAt: hoursAgo(2),
  });

  /** Stands in for the sheet: one button posting the remove to the route's real action. */
  function PostRemove() {
    const fetcher = useFetcher<ActionResult>();
    const answer = fetcher.state === "idle" ? fetcher.data : undefined;
    return (
      <>
        <button
          type="button"
          onClick={() => void fetcher.submit({ forUser: TEST_USER.id }, { method: "post" })}
        >
          Remove
        </button>
        {answer && <output data-answer={answer.ok ? "ok" : answer.error} />}
      </>
    );
  }

  const ROUTES: DeviceRoute[] = [
    {
      path: "/app/groups/:groupId/entries/:entryId/files/:documentId",
      module: { ...fileRoute, default: PostRemove },
    },
  ];

  /** `role` (an Easy helper unless named) posts the remove of a file on `entry`; the server answers as a writer. */
  const postRemove = async (entry: { id: string }, role: GroupRole = "easy_helper") => {
    const store = newDocumentStore();
    const file = await sealDocument(store, { kind: "entry", entryId: entry.id, name: "Arm photo" });
    store.documents.push(file);
    const calls = apiCalls();
    await renderWithDevice({
      route: ROUTES,
      url: appUrls.entryFile(TEST_GROUP.id, entry.id, file.id),
      role,
      connected: true,
      fixtures: [MY_NOTE, THEIR_NOTE, MOVED, MOVED_TO, documentRows(store, role)],
      api: calls.record(documentHandlers(store, "caretaker", async () => {})),
    });
    await userEvent.click(await found(() => document.querySelector("button")));
    const answer = await found(() => document.querySelector("[data-answer]"));
    return { answer: answer.getAttribute("data-answer"), removes: calls.of("documents.remove") };
  };

  describe("removing an entry's file checks who may change the entry", () => {
    test("on another's note it is refused as a missing file, without calling the server", async () => {
      const { answer, removes } = await postRemove(THEIR_NOTE);
      expect(answer).toBe(textOf(profilePages)("errors.nothingToDo"));
      expect(removes).toEqual([]);
    });

    test("on their own note it removes", async () => {
      const { answer, removes } = await postRemove(MY_NOTE);
      expect(answer).toBe("ok");
      expect(removes).toHaveLength(1);
    });

    test("a writer's post on a rescheduled event's file is refused, without calling the server", async () => {
      const { answer, removes } = await postRemove(MOVED, "owner");
      expect(answer).toBe(textOf(profilePages)("errors.nothingToDo"));
      expect(removes).toEqual([]);
    });
  });
});
