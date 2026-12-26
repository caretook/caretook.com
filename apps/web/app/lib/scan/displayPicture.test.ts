import { describe, expect, test } from "vitest";
import { outlineInPhoto } from "./displayPicture";

// Where the outline over the live camera lies in the camera's photo. The live view fills its window from the
// middle of the camera's picture, so the photo has more at the sides that overflow.

describe("outlineInPhoto", () => {
  const photo = { width: 3000, height: 4000 };

  test("a window as wide as the photo and half as tall shows its middle band", () => {
    // 300 points wide shows all 3000 pixels across: 10 pixels a point; 200 points tall shows 2000 of the 4000.
    const view = { width: 300, height: 200 };
    const all = outlineInPhoto(photo, view, { x: 0, y: 0, ...view }, 0);
    expect(all).toEqual({ x: 0, y: 1000, width: 3000, height: 2000 });
    const middle = outlineInPhoto(photo, view, { x: 100, y: 50, width: 100, height: 100 }, 0);
    expect(middle).toEqual({ x: 1000, y: 1500, width: 1000, height: 1000 });
  });

  test("a wide window shows the photo's middle rows, cut at its top and foot", () => {
    const view = { width: 600, height: 200 };
    // 5 pixels a point across; the photo's 4000 rows are 800 points, of which the middle 200 show.
    expect(outlineInPhoto(photo, view, { x: 0, y: 0, width: 600, height: 200 }, 0)).toEqual({
      x: 0,
      y: 1500,
      width: 3000,
      height: 1000,
    });
  });

  test("the room round the outline is a part of its own sides, and never passes the photo's edge", () => {
    const view = { width: 300, height: 200 };
    const roomy = outlineInPhoto(photo, view, { x: 100, y: 50, width: 100, height: 100 }, 0.1);
    expect(roomy).toEqual({ x: 900, y: 1400, width: 1200, height: 1200 });
    const edge = outlineInPhoto(photo, view, { x: 0, y: 50, width: 300, height: 100 }, 0.5);
    expect(edge.x).toBe(0);
    expect(edge.width).toBe(3000);
    // Above and below the window the photo goes on: the room may reach into what the live view didn't show.
    expect(edge).toMatchObject({ y: 1000, height: 2000 });
  });
});
