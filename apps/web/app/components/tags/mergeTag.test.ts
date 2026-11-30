import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { mergeTagMessage } from "./MergeTagDialog";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("what merging a tag does, in English and Spanish", () => {
  const both = (uses: number) => [
    mergeTagMessage("Old & worn", "New", uses),
    mergeTagMessage("Old & worn", "New", uses, SPANISH),
  ];

  it("is a whole sentence for none, one, several and many", () => {
    const end = "para todas las personas del grupo, y “Old & worn” se elimina.";
    expect(both(0)).toEqual([
      "No record is tagged “Old & worn”, so it is just deleted.",
      "Ningún elemento tiene la etiqueta “Old & worn”, así que solo se elimina.",
    ]);
    expect(both(1)).toEqual([
      "“New” goes on the 1 record tagged “Old & worn”, for everyone in the group, and “Old & worn” is deleted.",
      `“New” se agrega al 1 elemento con la etiqueta “Old & worn”, ${end}`,
    ]);
    expect(both(3)).toEqual([
      "“New” goes on the 3 records tagged “Old & worn”, for everyone in the group, and “Old & worn” is deleted.",
      `“New” se agrega a los 3 elementos con la etiqueta “Old & worn”, ${end}`,
    ]);
    expect(both(1_000_000)[1]).toBe(
      `“New” se agrega a los 1000000 de elementos con la etiqueta “Old & worn”, ${end}`,
    );
  });
});
