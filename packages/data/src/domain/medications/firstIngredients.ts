/** How many ingredients show before the rest are a number or wait behind Show all: one number, everywhere. */
const INGREDIENTS_SHOWN = 4;

/** The first lines to show: all of them when only one would be left out. */
export const firstIngredients = <Line>(lines: readonly Line[]): readonly Line[] =>
  lines.length <= INGREDIENTS_SHOWN + 1 ? lines : lines.slice(0, INGREDIENTS_SHOWN);
