import type { ScanBarcode, ScannedProduct } from "@caretook/data/domain";

// A medicine box's own barcode, looked up in the table the apps carry
// (scripts/data/buildBarcodes.mjs). A pharmacy's own barcode says nothing here.

/** The codes a maker prints: a box's stripes, and the small square one. Never a pharmacy's (code 128). */
const KINDS = new Set(["ean13", "dataMatrix", "gs1DataBar"]);

/** Whether a 14-digit product number's last digit is the one its others make. */
const checks = (digits: string) =>
  [...digits].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 1 : 3), 0) % 10 === 0;

/**
 * The ten digits of the US drug code a barcode holds, or null. A drug's product
 * number is 03, the drug code, then a check digit (UPC-A comes as ean13, a zero
 * before it); a square code has it after 01.
 */
export function drugCode({ value, kind }: ScanBarcode): string | null {
  if (!KINDS.has(kind)) return null;
  const digits =
    kind === "ean13"
      ? /^\d{13}$/.test(value)
        ? `0${value}`
        : null
      : (/^\D{0,3}01\)?(\d{14})/.exec(value)?.[1] ?? null);
  return digits?.startsWith("03", 1) && checks(digits) ? digits.slice(3, 13) : null;
}

/** Looks products up in the table's text: a line each, its code first. */
export function barcodeTable(text: string): (barcode: ScanBarcode) => ScannedProduct | null {
  const seen = new Map<string, ScannedProduct | null>();
  const lineOf = (code: string) => {
    const at = text.indexOf(`\n${code}\t`);
    return at < 0 ? [] : [text.slice(at + 1, text.indexOf("\n", at + 1)).split("\t")];
  };
  return (barcode) => {
    const code = drugCode(barcode);
    if (!code) return null;
    const known = seen.get(code);
    if (known !== undefined) return known;
    // The labeler and product are its first eight digits or nine: only one of the two may be a product.
    const found = [...lineOf(code.slice(0, 8)), ...lineOf(code.slice(0, 9))];
    const [, name = "", strength, form, type] = found[0] ?? [];
    const product =
      found.length === 1
        ? {
            name,
            strength: strength || null,
            form: (form as ScannedProduct["form"]) || null,
            type: (type as ScannedProduct["type"]) || null,
          }
        : null;
    seen.set(code, product);
    return product;
  };
}

/** What failed, never what was read: an error's name and, for our own, its words. */
export const errorKind = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";

type LookUp = ReturnType<typeof barcodeTable>;
let table: LookUp | undefined;
let asked: Promise<void> | undefined;

/** Unpacks the app's own table, once, as a scan opens. A failed ask may be made again. */
export function loadBarcodes(): Promise<void> {
  asked ??= fetch("/barcodes.bin")
    .then(async (answer) => {
      if (!answer.ok || !answer.body) throw new Error(`The barcodes answered ${answer.status}`);
      table = barcodeTable(
        await new Response(answer.body.pipeThrough(new DecompressionStream("gzip"))).text(),
      );
    })
    .catch((error: unknown) => {
      // Said, not dropped: without the table a box's barcode fills nothing, and nothing else would tell.
      console.warn(
        "Barcodes: the table didn't load; a barcode fills nothing until it does",
        errorKind(error),
      );
      asked = undefined;
    });
  return asked;
}

/** The one product a barcode names: none until the table is here. */
export const lookUpBarcode: LookUp = (barcode) => table?.(barcode) ?? null;
