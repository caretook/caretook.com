import type { LinkedProviderName } from "../providers/entryProviders";
import type { ImportResult } from "../providers/providerImport";

import { ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { REMOVED_PROVIDER } from "../providers/entryProviders";
import { chipLabel, withText } from "../providers/entryProvidersText";
import {
  ALREADY_HERE,
  alreadyIn,
  copiedTo,
  COPY_ACTION,
  COPY_BUTTON,
  copyTitle,
  fromGroupHeading,
  IMPORT_ACTION,
  IMPORT_TITLE,
  importButtonLabel,
  importSummary,
  notesStayIn,
} from "../providers/importWording";
import { announcementText, editingLabel, listNames, liveDotLabel, writingLabel } from "./liveText";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

/** English (the same with and without words) and Spanish. */
const both = <T>(write: (words?: typeof ENGLISH) => T): [T, T] => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};

const MANY = ["Ana", "Sam", "Lee", "Inés"];

describe("who is writing, in English and Spanish", () => {
  it("lists names: none, one, two and many", () => {
    expect(both((w) => listNames([], w))).toEqual(["", ""]);
    expect(both((w) => listNames(["Ana"], w))).toEqual(["Ana", "Ana"]);
    expect(both((w) => listNames(["Ana", "Inés"], w))).toEqual(["Ana and Inés", "Ana e Inés"]);
    expect(both((w) => listNames(MANY, w))).toEqual(["Ana, Sam, Lee and Inés", "Ana, Sam, Lee e Inés"]);
  });

  it("says who is writing: none, one, two and many", () => {
    expect(both((w) => writingLabel([], w))[0]).toBe(" are writing");
    expect(both((w) => writingLabel(["Ana"], w))).toEqual(["Ana is writing", "Ana está escribiendo"]);
    expect(both((w) => writingLabel(["Ana", "Sam"], w))).toEqual([
      "Ana and Sam are writing",
      "Ana y Sam están escribiendo",
    ]);
    expect(both((w) => writingLabel(MANY, w))).toEqual([
      "Ana, Sam, Lee and Inés are writing",
      "Ana, Sam, Lee e Inés están escribiendo",
    ]);
  });

  it("labels the live dot: none, one, two and many", () => {
    expect(both((w) => liveDotLabel([], w))[0]).toBe("Being written now by ");
    expect(both((w) => liveDotLabel(["Ana"], w))).toEqual([
      "Being written now by Ana",
      "Ana está escribiendo aquí ahora",
    ]);
    expect(both((w) => liveDotLabel(["Ana", "Sam"], w))).toEqual([
      "Being written now by Ana and Sam",
      "Ana y Sam están escribiendo aquí ahora",
    ]);
    expect(both((w) => liveDotLabel(MANY, w))).toEqual([
      "Being written now by Ana, Sam, Lee and Inés",
      "Ana, Sam, Lee e Inés están escribiendo aquí ahora",
    ]);
  });

  it("names the editors' avatars: none, one, two and many", () => {
    expect(both((w) => editingLabel([], w))[0]).toBe(" are editing");
    expect(both((w) => editingLabel(["Ana"], w))).toEqual(["Ana is editing", "Ana está editando"]);
    expect(both((w) => editingLabel(["Ana", "Sam"], w))).toEqual([
      "Ana and Sam are editing",
      "Ana y Sam están editando",
    ]);
    expect(both((w) => editingLabel(MANY, w))).toEqual([
      "Ana, Sam, Lee and Inés are editing",
      "Ana, Sam, Lee e Inés están editando",
    ]);
  });

  it("announces a document, its title as it was written", () => {
    const title = "PT & {{names}} $t(someone)";
    const announced = (names: string[]) =>
      both((w) =>
        announcementText(
          { id: "a", title, editors: names.map((userId) => ({ userId, lastEditAt: "" })) },
          (id) => id,
          w,
        ),
      );
    expect(announced(["Ana"])).toEqual([`Ana is writing: ${title}`, `Ana está escribiendo: ${title}`]);
    expect(announced(["Ana", "Sam"])).toEqual([
      `Ana and Sam are writing: ${title}`,
      `Ana y Sam están escribiendo: ${title}`,
    ]);
    expect(announced(MANY)).toEqual([
      `Ana, Sam, Lee and Inés are writing: ${title}`,
      `Ana, Sam, Lee e Inés están escribiendo: ${title}`,
    ]);
  });
});

describe("an entry's providers, in English and Spanish", () => {
  const provider = (name: string, deletedAt: string | null = null): LinkedProviderName => ({
    id: name,
    name,
    deletedAt,
  });
  const providers = ["Dr. A", "Dr. B", "Dr. C", "Dr. D"].map((name) => provider(name));
  const gone = provider("Dr. Gone", "2026-11-01T00:00:00.000Z");

  it("reads the with line: none, one, two and many", () => {
    const text = (n: number, shown?: number) => both((w) => withText(providers.slice(0, n), shown, w));
    expect(text(0)).toEqual(["", ""]);
    expect(text(1)).toEqual(["with Dr. A", "con Dr. A"]);
    expect(text(2)).toEqual(["with Dr. A, Dr. B", "con Dr. A, Dr. B"]);
    expect(text(3)).toEqual(["with Dr. A, Dr. B and 1 more", "con Dr. A, Dr. B y 1 más"]);
    expect(text(4)).toEqual(["with Dr. A, Dr. B and 2 more", "con Dr. A, Dr. B y 2 más"]);
    expect(text(4, 1)).toEqual(["with Dr. A and 3 more", "con Dr. A y 3 más"]);
  });

  it("never names a deleted one", () => {
    expect(both((w) => chipLabel(gone, w))).toEqual(["Removed provider", "Profesional de salud eliminado"]);
    expect(both((w) => chipLabel(providers[0]!, w))).toEqual(["Dr. A", "Dr. A"]);
    expect(both((w) => withText([gone], undefined, w))).toEqual([
      "with Removed provider",
      "con Profesional de salud eliminado",
    ]);
    expect(REMOVED_PROVIDER).toBe("Removed provider");
  });
});

describe("importing providers, in English and Spanish", () => {
  const added = (id: string, practiceId: string | null = null): ImportResult => ({
    sourceId: `s-${id}`,
    status: "added",
    id,
    practice: practiceId ? "copied" : null,
    practiceId,
  });
  const here = (id: string): ImportResult => ({
    sourceId: `s-${id}`,
    status: "alreadyHere",
    id,
    practice: null,
    practiceId: null,
  });
  const summary = (...results: ImportResult[]) => both((w) => importSummary(results, w));

  it("counts what was added: none, one, two and many", () => {
    expect(summary()).toEqual(["Nothing imported.", "No se importó nada."]);
    expect(summary(added("a"))).toEqual(["Imported 1 provider.", "Se importó 1 profesional de salud."]);
    expect(summary(added("a"), added("b"))).toEqual([
      "Imported 2 providers.",
      "Se importaron 2 profesionales de salud.",
    ]);
    expect(summary(...["a", "b", "c", "d"].map((id) => added(id)))).toEqual([
      "Imported 4 providers.",
      "Se importaron 4 profesionales de salud.",
    ]);
  });

  it("counts the practices copied along", () => {
    expect(summary(added("a", "p"))).toEqual([
      "Imported 1 provider and 1 practice.",
      "Se importaron 1 profesional de salud y 1 consultorio.",
    ]);
    expect(summary(added("a", "p"), added("b", "q"))).toEqual([
      "Imported 2 providers and 2 practices.",
      "Se importaron 2 profesionales de salud y 2 consultorios.",
    ]);
  });

  it("counts what was already here: one, two and many, alone and after an import", () => {
    expect(summary(here("a"))).toEqual([
      "Nothing imported: 1 was already here.",
      "No se importó nada: 1 ya estaba aquí.",
    ]);
    expect(summary(here("a"), here("b"))).toEqual([
      "Nothing imported: 2 were already here.",
      "No se importó nada: 2 ya estaban aquí.",
    ]);
    expect(summary(added("a"), here("b"))).toEqual([
      "Imported 1 provider. 1 was already here.",
      "Se importó 1 profesional de salud. 1 ya estaba aquí.",
    ]);
    expect(summary(added("a", "p"), here("b"), here("c"), here("d"))).toEqual([
      "Imported 1 provider and 1 practice. 3 were already here.",
      "Se importaron 1 profesional de salud y 1 consultorio. 3 ya estaban aquí.",
    ]);
  });

  it("names the group and the provider", () => {
    const group = "Lou & Kin";
    expect(both((w) => fromGroupHeading(group, w))).toEqual(["From Lou & Kin", "De Lou & Kin"]);
    expect(both((w) => notesStayIn(group, w))).toEqual([
      "Provider notes stay in Lou & Kin.",
      "Las notas del profesional de salud se quedan en Lou & Kin.",
    ]);
    expect(both((w) => copyTitle("Dr. O'Example", w))).toEqual([
      "Copy Dr. O'Example",
      "Copiar Dr. O'Example",
    ]);
    expect(both((w) => copiedTo(group, w))).toEqual(["Copied to Lou & Kin.", "Se copió en Lou & Kin."]);
    expect(both((w) => alreadyIn(group, w))).toEqual([
      "Already in Lou & Kin. Nothing was copied.",
      "Ya está en Lou & Kin. No se copió nada.",
    ]);
  });

  it("counts what is ticked on the button: none, one, two and many", () => {
    for (const n of [0, 1, 2, 1234])
      expect(both((w) => importButtonLabel(n, w))).toEqual([`Import ${n}`, `Importar ${n}`]);
  });

  it("keeps the fixed words in English until a screen asks", () => {
    expect([IMPORT_ACTION, IMPORT_TITLE, ALREADY_HERE, COPY_ACTION, COPY_BUTTON]).toEqual([
      "Import from another group",
      "Import providers",
      "Already here",
      "Copy to another group",
      "Copy",
    ]);
  });
});
