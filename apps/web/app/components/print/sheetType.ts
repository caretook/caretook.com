// The type of a printed sheet, in points: one scale for every page, so that a heading or a table looks the same
// wherever it is. All of it is a multiple of `--type` (1 unless a sheet sets it), so a sheet with room to spare
// prints larger. The classes say nothing of the screen.

export const sheetType = {
  /** A sheet's running text. */
  body: "print:text-[length:calc(var(--type,1)*10pt)] print:leading-[1.32]",
  title: "print:text-[length:calc(var(--type,1)*14pt)] print:leading-[1.1]",
  /** A section's heading, over a rule. */
  heading:
    "print:mb-[1.6mm] print:border-b print:border-base-content/55 print:pb-[0.9mm] print:text-[length:calc(var(--type,1)*10.5pt)] print:leading-[1.15] print:font-bold print:break-after-avoid",
  /** A heading inside a box. */
  boxHeading: "print:text-[length:calc(var(--type,1)*10.5pt)] print:leading-[1.15] print:font-bold",
  /** A group's heading inside a section. */
  group:
    "print:break-after-avoid print:text-[length:calc(var(--type,1)*9.5pt)] print:leading-[1.32] print:font-bold",
  /** Text beside the running text: a label, a hint, whose sheet it is. */
  small: "print:text-[length:calc(var(--type,1)*9pt)] print:leading-[1.3]",
  table: "print:text-[length:calc(var(--type,1)*9.5pt)] print:leading-[1.32]",
  tableHead: "print:text-[length:calc(var(--type,1)*8.5pt)] print:leading-[1.32]",
  badge: "print:text-[length:calc(var(--type,1)*7.5pt)] print:leading-[1.5]",
} as const;

/** A printed list read down columns side by side; what is in them says what stays whole (`break-inside-avoid`). */
export const sheetColumns = {
  two: "print:columns-2 print:gap-x-[8mm]",
  three: "print:columns-3 print:gap-x-[8mm]",
} as const;
