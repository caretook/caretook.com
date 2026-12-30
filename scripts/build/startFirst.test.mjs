import { describe, expect, it } from "vitest";
import { isBlank, pickSimulator, startedIn } from "./startFirst.mjs";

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

  it("takes the iPhone simulator that is running, else one of the newest system", () => {
    const one = (name, state = "Shutdown") => ({ udid: `${name}-id`, name, state, isAvailable: true });
    const devices = {
      "com.apple.CoreSimulator.SimRuntime.iOS-9-0": [one("iPhone old")],
      "com.apple.CoreSimulator.SimRuntime.iOS-26-1": [one("iPad"), one("iPhone new")],
      "com.apple.CoreSimulator.SimRuntime.watchOS-30-0": [one("iPhone watch")],
    };
    expect(pickSimulator(devices).name).toBe("iPhone new");
    devices["com.apple.CoreSimulator.SimRuntime.iOS-9-0"].push(one("iPhone running", "Booted"));
    expect(pickSimulator(devices)).toMatchObject({ name: "iPhone running", running: true });
    expect(() => pickSimulator({})).toThrow(/no iPhone simulator/);
  });
});
