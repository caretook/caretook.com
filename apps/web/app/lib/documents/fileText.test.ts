import { DOCUMENT_TEXT_MAX, fileTextZSchema } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { fileText, holdText, textRead } from "./fileText";

const pdf = (lines: { text: string; page?: number }[], over: object = {}) => ({
  text: { lines, barcodes: [], pages: 2, pagesRead: 2, ...over },
  photo: false,
});

describe("fileText", () => {
  it("gives the lines page by page, the pages in order", () => {
    const read = pdf([
      { text: "Rest at home", page: 1 },
      { text: "Visit report", page: 0 },
      { text: "Seen on December 3", page: 0 },
    ]);
    expect(fileText(read)).toEqual({
      text: "Visit report\nSeen on December 3\n\nRest at home",
      pages: 2,
      pagesRead: 2,
      cut: false,
    });
  });

  it("counts a page that is a picture nothing read as not read", () => {
    const read = pdf([{ text: "Visit report", page: 0 }], { pages: 34, pagesRead: 20, unread: 3 });
    expect(fileText(read)).toMatchObject({ pages: 34, pagesRead: 17 });
  });

  it("gives a photo no pages, and nothing for no words", () => {
    expect(fileText({ ...pdf([{ text: "Visit report" }]), photo: true })).toMatchObject({
      pages: null,
      pagesRead: null,
    });
    expect(fileText(pdf([{ text: " " }]))).toBeNull();
  });

  it("cuts at the limit, never through a character, and says so", () => {
    const read = fileText(pdf([{ text: `${"a".repeat(DOCUMENT_TEXT_MAX - 1)}😀 and more` }]))!;
    expect(read.cut).toBe(true);
    expect(read.text).toBe("a".repeat(DOCUMENT_TEXT_MAX - 1));
    // What it gives is what the server takes, unchanged.
    expect(fileTextZSchema.parse(read)).toEqual(read);
  });

  it("is held by the very file it was read from", () => {
    const [one, same] = [new Blob(["paper"]), new Blob(["paper"])];
    holdText(one, pdf([{ text: "Visit report" }]));
    expect(textRead(one)?.text).toBe("Visit report");
    expect(textRead(same)).toBeUndefined();
  });
});
