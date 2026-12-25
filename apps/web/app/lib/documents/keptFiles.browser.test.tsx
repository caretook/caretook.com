import type { GroupRole } from "../../../test/fixtures";
import type { DocumentStore, SeededDocument } from "~/routes/app/groups/profile/documentsWorld";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  documentHandlers,
  documentRows,
  newDocumentStore,
  sealDocument,
  tinyPdf,
} from "~/routes/app/groups/profile/documentsWorld";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { installTestDatabase } from "~/lib/sync";
import { renderWithDevice } from "../../../test/device";
import { newId, TEST_USER } from "../../../test/fixtures";
import { forgetDeviceFiles, keptIds, openKept } from "./deviceFiles";
import {
  runKeptFiles,
  setKept,
  useKept,
  useKeptFilesRunner,
  useKeptIds,
  type KeptFilesRun,
} from "./keptFiles";

// The kept files' runner over the stand-in server and store: what's wanted
// (a default kind, or on the keep list) is fetched and kept while online, one
// file at a time; what's no longer wanted, removed or gone from the device, is
// dropped. Fictional files only.

const ROLE: GroupRole = "owner";

let runs: KeptFilesRun[] = [];
let online = true;

beforeEach(async () => {
  online = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  await forgetDeviceFiles();
});

afterEach(() => {
  for (const run of runs) run.stop();
  runs = [];
  delete (navigator as { onLine?: boolean }).onLine;
});

/** Shows what the hooks read: the kept ids, and whether `watched` is on the keep list. */
function KeptProbe({ watched }: { watched: string }) {
  const kept = useKeptIds();
  const on = useKept(watched);
  return <output data-kept={[...kept].sort().join(",")} data-on-list={on ? "yes" : "no"} />;
}

const probe = () => document.querySelector<HTMLOutputElement>("output[data-kept]");

/** A device with `seeds` sealed into the stand-in and synced down, its runner started. */
const start = async (seeds: SeededDocument[], { watched = "" } = {}) => {
  const store: DocumentStore = newDocumentStore();
  for (const seed of seeds) store.documents.push(await sealDocument(store, { id: newId(), ...seed }));
  const handlers = documentHandlers(store, ROLE, () => Promise.resolve());
  // Each ask for links, with what was kept by then.
  const linksAsked: { id: string; keptThen: number }[] = [];
  const device = await renderWithDevice({
    element: <KeptProbe watched={watched} />,
    role: ROLE,
    fixtures: documentRows(store, ROLE),
    api: {
      ...handlers,
      "documents.links": async (input: unknown) => {
        const keptThen = (await keptIds(TEST_USER.id)).length;
        linksAsked.push({ id: (input as { id: string }).id, keptThen });
        return handlers["documents.links"](input);
      },
    },
  });
  const run = runKeptFiles(device.db, device.user.id);
  runs.push(run);
  return { device, store, ids: store.documents.map((d) => d.id), linksAsked, run };
};

const kept = async () => (await keptIds(TEST_USER.id)).sort();

describe("kept files", () => {
  test("the /app frame starts the runner by itself (B-3825)", async () => {
    const store: DocumentStore = newDocumentStore();
    const id = newId();
    store.documents.push(await sealDocument(store, { id, kind: "directive", name: "DNR form" }));
    await renderWithDevice({
      element: <p>Fictional screen</p>,
      role: ROLE,
      frame: true,
      fixtures: documentRows(store, ROLE),
      api: documentHandlers(store, ROLE, () => Promise.resolve()),
    });
    await expect.poll(kept).toEqual([id]);
  });

  test("a default kind is kept and opens; another kind only once it's on the keep list", async () => {
    const pdf = tinyPdf();
    const { ids } = await start([
      { kind: "directive", mime: "application/pdf", bytes: pdf, name: "DNR form" },
      { kind: "other", name: "Fictional pharmacy receipt" },
    ]);
    const [directive = "", other = ""] = ids;

    await expect.poll(kept).toEqual([directive]);
    const opened = await openKept(TEST_USER.id, directive);
    expect([...(opened?.file ?? [])]).toEqual([...pdf]);
    expect(probe()?.dataset.kept).toBe(directive);

    await setKept(other, true);
    await expect.poll(kept).toEqual([directive, other].sort());
    await expect.poll(() => probe()?.dataset.kept).toBe([directive, other].sort().join(","));

    await setKept(other, false);
    await expect.poll(kept).toEqual([directive]);
  });

  test("the keep list's switch reads back live", async () => {
    const id = newId();
    await start([], { watched: id });
    expect(probe()?.dataset.onList).toBe("no");
    await setKept(id, true);
    await expect.poll(() => probe()?.dataset.onList).toBe("yes");
    await setKept(id, false);
    await expect.poll(() => probe()?.dataset.onList).toBe("no");
  });

  test("a removed row, and a row gone from the device, are dropped", async () => {
    const { device, store, ids } = await start([
      { kind: "directive", name: "DNR form" },
      { kind: "insurance", name: "Fictional insurance card" },
    ]);
    const [removed = "", gone = ""] = ids;
    await expect.poll(kept).toEqual([removed, gone].sort());

    const row = store.documents.find((d) => d.id === removed);
    if (row) row.deletedAt = "2027-06-09T19:00:00.000Z";
    await device.sync(documentRows(store, ROLE));
    await expect.poll(kept).toEqual([gone]);

    await device.unsync(documentRows(store, ROLE).filter((fixture) => fixture.id === gone));
    await expect.poll(kept).toEqual([]);
  });

  test("offline nothing is fetched; going online fetches, one file at a time", async () => {
    online = false;
    const { linksAsked, ids, run } = await start([
      { kind: "directive", name: "DNR form" },
      { kind: "id", name: "Fictional ID card" },
      { kind: "insurance", name: "Fictional insurance card" },
    ]);
    await run.settled();
    expect(linksAsked).toEqual([]);
    expect(await kept()).toEqual([]);

    online = true;
    window.dispatchEvent(new Event("online"));
    await expect.poll(kept).toEqual([...ids].sort());
    // Each file was asked for only once the one before it was kept.
    expect(linksAsked.map((asked) => asked.keptThen)).toEqual([0, 1, 2]);
  });

  test("a file the store doesn't have is skipped quietly, and not asked for again (B-1929)", async () => {
    const warn = vi.spyOn(console, "warn");
    const store: DocumentStore = newDocumentStore();
    // The kept one sorts first, so it's fetched before the missing one.
    const [keptId = "", missingId = ""] = [newId(), newId()].sort();
    const present = await sealDocument(store, { id: keptId, kind: "other", name: "Fictional receipt" });
    const missing = await sealDocument(store, { id: missingId, kind: "directive", name: "DNR form" });
    store.documents.push(present, missing);
    store.objects.delete(missing.fileKey);
    const handlers = documentHandlers(store, ROLE, () => Promise.resolve());
    const asked: string[] = [];
    // The missing file's first ask waits, so a pass runs while its fetch does.
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (answer = resolve));
    const device = await renderWithDevice({
      element: <KeptProbe watched="" />,
      role: ROLE,
      fixtures: documentRows(store, ROLE),
      api: {
        ...handlers,
        "documents.links": async (input: unknown) => {
          const { id } = input as { id: string };
          asked.push(id);
          if (id === missing.id && asked.filter((one) => one === id).length === 1) await held;
          return handlers["documents.links"](input);
        },
      },
    });
    await setKept(present.id, true);
    const run = runKeptFiles(device.db, device.user.id);
    runs.push(run);

    await expect.poll(kept).toEqual([present.id]);
    await expect.poll(() => asked).toContain(missing.id);
    // A pass while the missing file is being fetched: it drops the other one.
    await setKept(present.id, false);
    await expect.poll(kept).toEqual([]);
    answer();
    await run.settled();
    await device.sync(documentRows(store, ROLE));
    await run.settled();
    expect(asked.filter((id) => id === missing.id)).toHaveLength(1);
    expect(warn.mock.calls.flat().join(" ")).not.toContain(missing.id);
    warn.mockRestore();
  });

  // Sign-out and a session ended elsewhere close the database under an /app
  // layout still mounted; leaving /app first stops the runner before it.
  test.each(["the runner stops, then the database closes", "the database closes under the runner"])(
    "a read under way as %s says nothing; a failure while it runs still warns (B-2157)",
    async (order) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const warnings = () => warn.mock.calls.filter(([said]) => String(said).startsWith("Kept files:"));
      try {
        const { device, run } = await start([{ kind: "directive", name: "DNR form" }]);
        await expect.poll(kept).toHaveLength(1);
        const { powersync } = device.db;
        // Each count of the upload queue waits here, then fails as a closed database's does.
        const counts: (() => void)[] = [];
        vi.spyOn(powersync, "get").mockImplementation(
          () =>
            new Promise((_, reject) => {
              counts.push(() => reject(new Error("Client has already been closed")));
            }),
        );
        const fail = async (nth: number) => {
          await expect.poll(() => counts.length).toBe(nth);
          counts[nth - 1]?.();
        };

        device.connect(true);
        await fail(1);
        await expect.poll(warnings).toHaveLength(1);

        device.connect(false);
        await expect.poll(() => counts.length).toBe(2);
        if (order.startsWith("the runner")) run.stop();
        await powersync.close();
        await fail(2);
        // IndexedDB answers in a later task, so the rejection's handlers have run by then.
        await kept();
        expect(warnings()).toHaveLength(1);
      } finally {
        warn.mockRestore();
      }
    },
  );
});

test("the runner's code arriving once the database is let go (a sign-out) starts nothing", async () => {
  await installTestDatabase(null);
  function Late() {
    useKeptFilesRunner(TEST_USER.id);
    return <p>Still here</p>;
  }
  await render(<Late />);
  await expect.element(page.getByText("Still here")).toBeVisible();
});
