const rowOf = (within: HTMLElement, key: string | undefined) =>
  [...within.querySelectorAll<HTMLElement>("[data-sheet-row]")].find((el) => el.dataset.sheetRow === key);

/** Whether the sheet's list shows that row. */
export const hasRow = (within: HTMLElement, key: string) => !!rowOf(within, key);

/**
 * Focus a control of one row of the sheet's list (`key`'s `data-sheet-row`),
 * else its ×, else the search's place (not its box, which would open its list:
 * typing or ArrowDown there moves into the box).
 */
export const focusRow = (within: HTMLElement, key: string | undefined, control: string) => {
  const row = rowOf(within, key);
  const search = within.querySelector<HTMLElement>("[data-people-search]");
  const to =
    row?.querySelector<HTMLElement>(control) ??
    row?.querySelector<HTMLElement>("[data-sheet-remove]") ??
    search;
  to?.focus();
};
