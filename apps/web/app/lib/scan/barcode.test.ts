import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { barcodeTable, drugCode, loadBarcodes, lookUpBarcode } from "./barcode";

const TABLE = `# made up
12345678\tExampril\t10 mg\ttablet\tprescription
123456789\tOther\t\tcream\totc
55555444\tSamplol ER\t25 mg\ttablet\tprescription
666667777\tFictafen\t200 mg\tcapsule\totc
`;
const lookUp = barcodeTable(TABLE);

/** A product number with its right last digit. */
const withCheck = (thirteen: string) => {
  const sum = [...thirteen].reduce((all, digit, i) => all + Number(digit) * (i % 2 ? 1 : 3), 0);
  return `${thirteen}${(10 - (sum % 10)) % 10}`;
};
const box = (code: string) => withCheck(`003${code}`);

describe("a box's barcode", () => {
  it("is read from the stripes, the stacked stripes and the square code", () => {
    const number = box("5555544401");
    const samplol = { name: "Samplol ER", strength: "25 mg", form: "tablet", type: "prescription" };
    expect(lookUp({ kind: "ean13", value: number.slice(1) })).toEqual(samplol);
    expect(lookUp({ kind: "gs1DataBar", value: `01${number}` })).toEqual(samplol);
    expect(lookUp({ kind: "dataMatrix", value: `01${number}17281231\x1d10AB12` })).toEqual(samplol);
    expect(lookUp({ kind: "dataMatrix", value: `\x1d01${number}21123` })).toEqual(samplol);
    expect(lookUp({ kind: "ean13", value: box("6666677771").slice(1) })?.name).toBe("Fictafen");
  });

  it("says nothing when two products fit, or none does", () => {
    expect(lookUp({ kind: "ean13", value: box("1234567890").slice(1) })).toBeNull();
    expect(lookUp({ kind: "ean13", value: box("1234567810").slice(1) })?.name).toBe("Exampril");
    expect(lookUp({ kind: "ean13", value: box("9999999999").slice(1) })).toBeNull();
  });

  it("ignores a pharmacy's own code, another trade's product and a misread digit", () => {
    const number = box("5555544401");
    expect(drugCode({ kind: "code128", value: `01${number}` })).toBeNull();
    expect(drugCode({ kind: "ean13", value: withCheck("0041234567890").slice(1) })).toBeNull();
    const wrong = number.slice(0, 13) + ((Number(number[13]) + 1) % 10);
    expect(drugCode({ kind: "ean13", value: wrong.slice(1) })).toBeNull();
    expect(drugCode({ kind: "dataMatrix", value: "RX 7000123" })).toBeNull();
  });
});

it("carries a table that reads as one", () => {
  const packed = readFileSync(new URL("../../../native-data/barcodes.bin", import.meta.url));
  const lines = gunzipSync(packed).toString().trimEnd().split("\n").slice(1);
  expect(
    lines.filter((line) => !/^\d{8,9}\t[^\t]+\t[^\t]*\t[a-z]+\t(?:prescription|otc)$/.test(line)),
  ).toEqual([]);
  // The apps carry it whole and no build budget weighs it (`scripts/build/native.mjs` copies it in): a rebuild
  // that doubles it must fail here.
  expect(packed.length).toBeLessThan(2_000_000);
});

it("says so when the table doesn't load, fills nothing, and asks again the next time", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const ask = vi.fn(() => Promise.reject(new TypeError("Load failed")));
  vi.stubGlobal("fetch", ask);
  await loadBarcodes();
  expect(warn).toHaveBeenCalledOnce();
  expect(String(warn.mock.calls[0]?.[1])).toContain("TypeError");
  expect(lookUpBarcode({ kind: "ean13", value: box("12345678") })).toBeNull();
  await loadBarcodes();
  expect(ask).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
  warn.mockRestore();
});
