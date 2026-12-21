import {
  AVATAR_COLORS as APP_AVATAR_COLORS,
  AVATAR_ICONS as APP_AVATAR_ICONS,
  TAG_COLORS as APP_TAG_COLORS,
} from "@caretook/data/schema";
import { highlightParts as appHighlightParts } from "@caretook/data/domain";
import { AVATAR_COLORS, AVATAR_ICONS, highlightParts, TAG_COLORS } from "@caretook/ui";
import { describe, expect, test } from "vitest";

// The kit's palette ids and highlight split are copies of the data package's (the kit can't import it):
// a colour or icon added to one and not the other would draw an avatar or chip with no tokens.
describe("the kit's types match the data package's", () => {
  test("the avatar and tag palettes", () => {
    expect(AVATAR_COLORS).toEqual(APP_AVATAR_COLORS);
    expect(AVATAR_ICONS).toEqual(APP_AVATAR_ICONS);
    expect(TAG_COLORS).toEqual(APP_TAG_COLORS);
  });

  test("the highlight split", () => {
    const ranges = [
      { start: 0, end: 3 },
      { start: 8, end: 12 },
    ];
    expect(highlightParts("Dr. Lena Okafor", ranges)).toEqual(appHighlightParts("Dr. Lena Okafor", ranges));
  });
});
