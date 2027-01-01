import type { ScanKind } from "@caretook/data/domain";
import type { ScanFound } from "./scanFound";

import { askedSpecimen } from "@caretook/data/domain";
import { afterEach, describe, expect, it } from "vitest";
import { renderHook } from "vitest-browser-react";
import { forgetUserData } from "~/lib/auth/forgetUserData";
import {
  dropWaitingScans,
  endScan,
  endSitting,
  growScan,
  keepPaper,
  keepRows,
  keepScan,
  leaveForForm,
  markAdded,
  pdfsToKeep,
  readOnIn,
  readScanAs,
  removeScan,
  rereadWords,
  scansNow,
  startScan,
  tickPdf,
  useWaitingScans,
} from "./waitingScans";

const FOUND = { text: "EXAMPLOL 5 MG", readings: [] } as unknown as ScanFound<ScanKind>;

afterEach(dropWaitingScans);

const ids = (hook: { result: { current: readonly { id: number }[] } }) =>
  hook.result.current.map((one) => one.id);

it("holds each group's scans apart, the oldest first, until each ends", async () => {
  const ours = await renderHook(() => useWaitingScans("ours", "ana"));
  const theirs = await renderHook(() => useWaitingScans("theirs", "ana"));
  const [first, second, other] = [
    startScan("ours", "ana"),
    startScan("ours", "ana"),
    startScan("theirs", "ana"),
  ];
  keepScan(second, FOUND);
  // Each with the time it was made (the one list's order), which the clock gives.
  await expect
    .poll(() => ours.result.current.map(({ at, ...rest }) => ({ ...rest, timed: typeof at === "number" })))
    .toEqual([
      { id: first, groupId: "ours", userId: "ana", found: null, as: "note", timed: true },
      { id: second, groupId: "ours", userId: "ana", found: FOUND, as: "note", timed: true },
    ]);
  expect(ids(theirs)).toEqual([other]);
  // A box that comes back is given what waited: the scans outlive whoever showed them.
  await ours.unmount();
  const again = await renderHook(() => useWaitingScans("ours", "ana"));
  expect(ids(again)).toEqual([first, second]);
  endScan(second);
  await expect.poll(() => ids(again)).toEqual([first]);
});

it("shows nobody another person's scans, and drops them when someone else's Jot is up", async () => {
  const kept = startScan("ours", "ana");
  keepScan(kept, FOUND);
  const other = await renderHook(() => useWaitingScans("ours", "ben"));
  expect(ids(other)).toEqual([]);
  await other.unmount();
  // Dropped, not only hidden: the first person back sees none either.
  const back = await renderHook(() => useWaitingScans("ours", "ana"));
  expect(ids(back)).toEqual([]);
});

it("keeps what waits as Jot closes, unread pastes too, and drops what is over", async () => {
  const hook = await renderHook(() => useWaitingScans("ours", "ana"));
  const [camera, pasted, read, saved, removed] = [
    startScan("ours", "ana"),
    startScan("ours", "ana", { text: "EXAMPLOL 5 MG" }),
    startScan("ours", "ana"),
    startScan("ours", "ana"),
    startScan("ours", "ana"),
  ];
  for (const id of [read, saved, removed]) keepScan(id, FOUND);
  markAdded(saved, { id: "action", label: "Examplol added" });
  removeScan(removed, true);
  await expect.poll(() => ids(hook)).toEqual([camera, pasted, read, saved, removed]);
  // Off to a label's full form and back: what was added is still said.
  leaveForForm();
  endSitting();
  await expect.poll(() => ids(hook)).toEqual([pasted, read, saved]);
  endSitting();
  await expect.poll(() => ids(hook)).toEqual([pasted, read]);
});

it("is emptied at sign-out, by the forget list: the same person back finds Jot empty", async () => {
  const hook = await renderHook(() => useWaitingScans("ours", "ana"));
  keepScan(startScan("ours", "ana"), FOUND);
  await expect.poll(() => ids(hook)).toHaveLength(1);
  void forgetUserData();
  await expect.poll(() => ids(hook)).toEqual([]);
  await hook.unmount();
  const back = await renderHook(() => useWaitingScans("ours", "ana"));
  expect(ids(back)).toEqual([]);
});

/** A row by its name alone. */
const named = (name: string, values: Record<string, string> = {}) => ({
  source: name,
  reading: { values: { name, ...values }, unsure: [] },
});

it("tells a later scan's groups of a question from the first's, which counts its own the same", () => {
  const asked = (name: string, head: string) =>
    named(name, { specimenAsked: `urine\n0.3\n${name}\n${head}` });
  const page = (row: object) =>
    ({
      text: "",
      readings: [{ kind: "labResults", rows: "many", found: [row] }],
    }) as unknown as ScanFound<ScanKind>;
  const id = startScan("ours", "ana");
  keepScan(id, page(asked("Creatinine", "Urinalysis")));
  growScan(id, page(asked("Sodium", "Metabolic Panel")));
  growScan(id, page(asked("Potassium", "Lytes")));
  const reading = scansNow().find((one) => one.id === id)?.found?.readings[0];
  const rows = reading?.rows === "many" ? reading.found : [];
  const asks = rows.map(({ reading }) =>
    askedSpecimen((reading.values as Record<string, string>).specimenAsked),
  );
  expect(asks.map((one) => [one?.name, one?.head])).toEqual([
    ["Creatinine", "Urinalysis"],
    ["Sodium", "Metabolic Panel"],
    ["Potassium", "Lytes"],
  ]);
  expect(new Set(asks.map((one) => one?.group)).size).toBe(3);
});

it("grows a line by another page: rows of a kind join, and a kind only the later page reads as is kept", () => {
  const page = (text: string, ...readings: { kind: string; rows: string; found: unknown }[]) =>
    ({ text, readings }) as unknown as ScanFound<ScanKind>;
  const id = startScan("ours", "ana");
  keepScan(id, page("Sodium 140", { kind: "labResults", rows: "many", found: [named("sodium")] }));
  growScan(
    id,
    page(
      "Potassium 4.1",
      { kind: "labResults", rows: "many", found: [named("potassium")] },
      { kind: "medications", rows: "many", found: ["examplol"] },
    ),
  );
  expect(scansNow().find((one) => one.id === id)?.found).toEqual({
    text: "Sodium 140\nPotassium 4.1",
    readings: [
      { kind: "labResults", rows: "many", found: [named("sodium"), named("potassium")] },
      { kind: "medications", rows: "many", found: ["examplol"] },
    ],
  });
});

it("keeps each PDF of a grown line, in the order scanned, and a photo's file only among its files", () => {
  const pdf = (name: string) => new File([name], `${name}.pdf`, { type: "application/pdf" });
  const page = (file?: File, photo?: Blob) =>
    ({
      text: "Sodium 140",
      readings: [],
      still: { text: "", ...(photo && { photo }) },
      file,
    }) as unknown as ScanFound<ScanKind>;
  const [one, two, picked] = [pdf("one"), pdf("two"), new File(["p"], "photo.jpg")];
  const line = (id: number) => scansNow().find((scan) => scan.id === id)!;
  const id = startScan("ours", "ana");
  keepScan(id, page(one));
  growScan(id, page(two));
  growScan(id, page(picked, picked));
  expect(line(id).pdfs).toEqual([one, two]);
  expect(line(id).files?.map(({ file }) => file)).toEqual([one, two, picked]);
  // None is kept but by the person's switch, which is for them all.
  expect(pdfsToKeep(line(id))).toEqual([]);
  tickPdf(id, true);
  expect(pdfsToKeep(line(id))).toEqual([one, two]);
  // The camera's own page first, which has no file: the PDF after it is kept all the same.
  const camera = startScan("ours", "ana");
  keepScan(camera, page(undefined, new Blob(["p"])));
  growScan(camera, page(two));
  expect(line(camera).pdfs).toEqual([two]);
});

it("keeps both PDFs of a grown line once more of their pages were read in its check", () => {
  const page = (name: string) =>
    ({
      text: name,
      readings: [{ kind: "labResults", rows: "many", found: [named(name)] }],
      still: { text: "" },
      file: new File([name], `${name}.pdf`, { type: "application/pdf" }),
    }) as unknown as ScanFound<ScanKind>;
  const [one, two] = [page("sodium"), page("potassium")];
  const id = startScan("ours", "ana");
  keepScan(id, one);
  growScan(id, two);
  tickPdf(id, true);
  const all = [named("sodium"), named("potassium"), named("calcium")];
  readOnIn(id, "labResults", all as never, undefined);
  const line = scansNow().find((scan) => scan.id === id)!;
  const reading = line.found?.readings[0];
  expect(reading?.rows === "many" && reading.found).toEqual(all);
  expect(pdfsToKeep(line)).toEqual([one.file, two.file]);
});

it("keeps both photos of a grown line, each row saying which it is from, until the line or its person goes", async () => {
  const hook = await renderHook(() => useWaitingScans("ours", "ana"));
  const photo = (name: string) => ({ photo: new Blob([name]), lines: [] });
  const [first, second] = [photo("first"), photo("second")];
  const page = (text: string, photos: object[], ...names: string[]) =>
    ({
      text,
      readings: [{ kind: "labResults", rows: "many", found: names.map((name) => named(name)) }],
      ...(photos.length && { pictures: photos }),
    }) as unknown as ScanFound<ScanKind>;
  const id = startScan("ours", "ana");
  const shown = () => {
    const found = scansNow().find((one) => one.id === id)?.found;
    const reading = found?.readings[0];
    return {
      pictures: found?.pictures,
      rows: reading?.rows === "many" ? reading.found.map(({ source, photo }) => [source, photo]) : [],
    };
  };
  // A page of a PDF has no photo: none of the others is taken for its own.
  keepScan(id, page("typed", [], "chloride"));
  growScan(id, page("one", [first], "sodium"));
  growScan(id, page("two", [second], "potassium"));
  expect(shown()).toEqual({
    pictures: [first, second],
    rows: [
      ["chloride", -1],
      ["sodium", 0],
      ["potassium", 1],
    ],
  });
  // Added, its Undo opens the check again: they go as that does, when Jot closes.
  markAdded(id, { id: "a", label: "Added" });
  expect(shown().pictures).toHaveLength(2);
  expect(scansNow()[0]?.added).toEqual({ id: "a", label: "Added" });
  // The medication a label's check added, by the action's own data.
  markAdded(id, { id: "a", label: "Added", data: { medicationId: "m1" } });
  expect(scansNow()[0]?.added?.medicationId).toBe("m1");
  endSitting();
  expect(scansNow()).toEqual([]);

  // Taken away, its Undo gives the photo back until Jot closes.
  const removed = startScan("ours", "ana");
  keepScan(removed, page("one", [first], "sodium"));
  removeScan(removed, true);
  expect(scansNow()[0]?.found?.pictures).toEqual([first]);
  endSitting();
  expect(scansNow()).toEqual([]);

  keepScan(startScan("ours", "ana"), page("one", [first], "sodium"));
  void forgetUserData();
  await expect.poll(scansNow).toEqual([]);
  await hook.unmount();
});

describe("a paper whose files are read after its check was left", () => {
  const words = (text: string) =>
    ({ text, readings: [{ kind: "paperwork", rows: "many", found: [] }] }) as ScanFound<ScanKind>;
  const files = [{ id: "one", file: new File([], "one.pdf") }];
  const head = {} as Parameters<typeof keepPaper>[1]["paper"];
  /** Left mid-read, with these rows; what ends the reading, and how the line stands. */
  const left = () => {
    const id = startScan("ours", "ana", { paper: files });
    keepScan(id, words("old"));
    const rows: [] = [];
    keepPaper(id, { rows, paper: head, files, reread: true }, words("old"));
    return {
      id,
      ends: () => keepPaper(id, { rows: [], paper: head, files }, words("new"), rows),
      now: () => scansNow().find((one) => one.id === id)!,
    };
  };

  it("takes the files' own words, unless it was read another way by then, or worked on so", () => {
    const plain = left();
    plain.ends();
    expect(plain.now()).toMatchObject({ found: { text: "new" }, reread: undefined });

    // Open as a list, whichever Jot opened it, with nothing done there yet.
    const asList = left();
    readScanAs(asList.id, "medicationList", { kind: "medicationList", rows: "many", found: [] });
    const open = asList.now();
    asList.ends();
    expect(asList.now()).toBe(open);

    // Worked on as a list, and a paper again.
    const worked = left();
    keepRows(worked.id, "medicationList", []);
    const kept = worked.now();
    worked.ends();
    expect(worked.now()).toBe(kept);
  });

  it("is a paper once a check of it was left with other files, whatever it was turned to meanwhile", () => {
    const { id, now } = left();
    readScanAs(id, "medicationList");
    const more = [...files, { id: "two", file: new File([], "two.pdf") }];
    keepPaper(id, { rows: [], paper: head, files: more }, words("both"));
    expect(now()).toMatchObject({ as: "paperwork", found: { text: "both" } });
  });

  it("has the files' own words for its other readings, whose work then stays as the paper is left again", () => {
    const { id, now } = left();
    rereadWords(id, words("new"));
    expect(now()).toMatchObject({ found: { text: "new" }, reread: "rows" });
    keepRows(id, "medicationList", []);
    keepPaper(id, { rows: [], paper: head, files }, words("new"));
    expect(Object.keys(now().kept ?? {}).sort()).toEqual(["medicationList", "paperwork"]);
    expect(now().reread).toBeUndefined();
  });
});
