import type { DeviceRoute } from "../../../../../../test/device";
import type { GroupRole } from "../../../../../../test/fixtures";
import type { ActionResult } from "~/lib/core/api";

import { profilePages } from "@caretook/data/i18n";
import { useFetcher } from "react-router";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { textOf } from "~/lib/i18n/text";
import { apiCalls } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { at, fx, hoursAgo, newId, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../../profile/documentsWorld";
import * as fileRoute from "./view/route";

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
