import { describe, expect, it } from "vitest";
import { isBlank, newestPhone, startedIn } from "./startFirst.mjs";

/** A 24-bit BMP, 8 by 16, whose pixels `at(x, y)` gives as grey. */
const bmp = (at) => {
  const file = Buffer.alloc(54 + 24 * 16);
  file.writeUInt32LE(54, 10);
  file.writeInt32LE(8, 18);
  file.writeInt32LE(16, 22);
  file.writeUInt16LE(24, 28);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) file.fill(at(x, y), 54 + y * 24 + x * 3, 57 + y * 24 + x * 3);
  return file;
};

describe("a build is started before it goes on a phone", () => {
  it("tells a blank page, whatever the clock and the home bar show, from one with something on it", () => {
    expect(isBlank(bmp(() => 255))).toBe(true);
    expect(isBlank(bmp((x, y) => (y < 2 || y > 13 ? x * 20 : 255)))).toBe(true);
    expect(isBlank(bmp((x, y) => (x === 4 && y === 8 ? 90 : 255)))).toBe(false);
  });

  it("knows the app's first screen from its start-up one by its log, and an error it started with", () => {
    const starting =
      '⚡️  To Native ->  App addListener 118\n⚡️  [error] - {"message":"No such key","errorMessage":"No such key"}\n';
    expect(startedIn(starting)).toEqual({ ready: false, error: null });
    expect(startedIn(`${starting}⚡️  To Native ->  App getLaunchUrl 119\r\n`)).toEqual({ ready: true, error: null });
    expect(startedIn(`${starting}⚡️  [error] - TypeError: x is undefined\r\n`)).toEqual({
      ready: false,
      error: "⚡️  [error] - TypeError: x is undefined",
    });
  });

  it("makes its simulator an iPhone on the newest iOS that is there", () => {
    const runtime = (identifier, version, names, isAvailable = true) => ({
      identifier: `com.apple.CoreSimulator.SimRuntime.${identifier}`,
      version,
      isAvailable,
      supportedDeviceTypes: names.map((name) => ({ name, identifier: `type ${name}` })),
    });
    const old = runtime("iOS-9-0", "9.0", ["iPhone old"]);
    expect(
      newestPhone([
        old,
        runtime("iOS-26-1", "26.1", ["iPad", "iPhone new"]),
        runtime("iOS-27-0", "27.0", ["iPhone gone"], false),
        runtime("watchOS-30-0", "30.0", ["iPhone watch"]),
      ]),
    ).toEqual({ name: "iPhone new", type: "type iPhone new", runtime: "com.apple.CoreSimulator.SimRuntime.iOS-26-1" });
    expect(newestPhone([old]).name).toBe("iPhone old");
    expect(() => newestPhone([])).toThrow(/no iPhone simulator/);
  });
});
