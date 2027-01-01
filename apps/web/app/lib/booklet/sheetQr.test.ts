import QRCode from "qrcode";
import { describe, expect, test } from "vitest";
import { QR_SIDE, sheetQr } from "./sheetQr";

/** The parts a path fills, a row a string. */
const drawn = (path: string) => {
  const rows = Array.from({ length: QR_SIDE }, () => Array<string>(QR_SIDE).fill("."));
  for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
    for (let i = 0; i < Number(width); i += 1) rows[Number(y)]![Number(x) + i] = "#";
  return rows.map((row) => row.join(""));
};

describe("sheetQr", () => {
  test.each([
    ["7KQ4M2XP", "H"],
    ["7KQ4M2XP-B", "H"],
    ["7KQ4M2XP-12", "Q"],
  ] as const)("%s is the library's own smallest symbol, at level %s", (text, errorCorrectionLevel) => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel });
    expect(modules.size).toBe(QR_SIDE);
    expect(drawn(sheetQr(text))).toEqual(
      Array.from({ length: QR_SIDE }, (_, y) =>
        Array.from({ length: QR_SIDE }, (_, x) => (modules.get(y, x) ? "#" : ".")).join(""),
      ),
    );
  });
});
