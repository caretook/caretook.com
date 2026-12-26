#!/usr/bin/env node
// The table a box's barcode is looked up in (apps/web/native-data/barcodes.bin,
// gzip), from the FDA's NDC directory (public domain, daily):
//   https://www.fda.gov/drugs/drug-approvals-and-databases/national-drug-code-directory
//
//   node scripts/data/buildBarcodes.mjs <product.txt> <date, YYYY-MM-DD>
//
// One line a product: its code without the dash (labeler and product), name,
// strength, form, type, tab-separated and sorted by code. The apps carry it, the
// web never (scripts/build/native.mjs). Named .bin: Android unpacks a .gz asset.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const OUT = fileURLToPath(new URL("../../apps/web/native-data/barcodes.bin", import.meta.url));

const TYPES = { "HUMAN PRESCRIPTION DRUG": "prescription", "HUMAN OTC DRUG": "otc" };

/** Not medicines a family keeps a list of, though the FDA lists them: sunscreens, sanitizers, tooth care. */
const NOT_LISTED =
  /OCTINOXATE|AVOBENZONE|OCTISALATE|OCTOCRYLENE|HOMOSALATE|ENSULIZOLE|TITANIUM DIOXIDE|BENZALKONIUM|BENZETHONIUM|CHLOROXYLENOL|TRICLOSAN|^ALCOHOL$|^ISOPROPYL ALCOHOL$|SODIUM FLUORIDE|SODIUM MONOFLUOROPHOSPHATE|STANNOUS FLUORIDE|ALUMINUM (?:ZIRCONIUM|CHLOROHYDRATE)|^OXYGEN$|^NITROGEN$/;

const formOf = (form, route) => {
  if (/DENTIFRICE|SHAMPOO|SOAP|KIT|GAS/.test(form)) return "";
  if (/^(?:TABLET|CAPSULE)/.test(form)) return form.startsWith("T") ? "tablet" : "capsule";
  if (form.startsWith("INJECT")) return "injection";
  if (form.startsWith("PATCH")) return "patch";
  if (/DROPS/.test(form)) return "drops";
  if (/^(?:SOLUTION|SUSPENSION|EMULSION)/.test(form) && /OPHTHALMIC|AURICULAR/.test(route)) return "drops";
  if (/RESPIRATORY|ORAL/.test(route) && /METERED|INHALANT/.test(form) && !/NASAL/.test(route))
    return "inhaler";
  // The app's own forms (B-3692): a box's barcode says what its printed words say (B-3897).
  if (/^OINTMENT/.test(form) && /TOPICAL|OPHTHALMIC|VAGINAL|RECTAL|NASAL/.test(route)) return "ointment";
  if (/^(?:CREAM|GEL|LOTION)/.test(form) && /TOPICAL|VAGINAL|RECTAL/.test(route)) return "cream";
  if (/^(?:SPRAY|AEROSOL, SPRAY)/.test(form) && /NASAL|TOPICAL|ORAL|SUBLINGUAL/.test(route)) return "spray";
  if (/^POWDER$/.test(form) && /TOPICAL/.test(route)) return "powder";
  if (
    /^(?:LIQUID|SOLUTION|SYRUP|SUSPENSION|ELIXIR|POWDER, FOR (?:SOLUTION|SUSPENSION))/.test(form) &&
    /ORAL/.test(route)
  )
    return "liquid";
  return "";
};

/** One ingredient's strength as a label prints it. A combination's order isn't the label's, so it has none. */
const strengthOf = (amount, unit) => {
  const per = /^(mg|ug|g|mL|\[iU\]|\[USP'U\]|meq)\/(\d*\.?\d*)(1|mL|g)?$/.exec(unit);
  if (!per || !/^\d*\.?\d+$/.test(amount)) return "";
  const [, what, count, of] = per;
  const said = `${amount.replace(/^\./, "0.")} ${{ ug: "mcg", "[iU]": "units", "[USP'U]": "units", meq: "mEq" }[what] ?? what}`;
  if (!of || of === "1") return count && count !== "1" ? "" : said;
  return `${said}/${count ? `${count.replace(/^\./, "0.")} ` : ""}${of}`;
};

/** "PROPRANOLOL HYDROCHLORIDE" → "Propranolol hydrochloride"; a brand's own capitals stay. */
const written = (name) => {
  const text = name.replace(/\s+/g, " ").trim();
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text;
  return (
    text.charAt(0).toUpperCase() +
    text
      .slice(1)
      .toLowerCase()
      .replace(/\b(?:er|xr|sr|xl|dr|cr|la|hcl|odt)\b/g, (end) => (end === "hcl" ? "HCl" : end.toUpperCase()))
  );
};
const RELEASE = /\b(?:ER|XR|SR|XL|DR|CR|CD|LA|EC|XT|extended|delayed)\b/i;

/** The table's lines, from the directory's rows (its header's names as keys). */
export function barcodeLines(rows) {
  const byCode = new Map();
  const add = (code, line) => byCode.set(code, (byCode.get(code) ?? new Set()).add(line));
  for (const row of rows) {
    const type = TYPES[row.PRODUCTTYPENAME];
    const code = row.PRODUCTNDC.replace("-", "");
    const form = formOf(row.DOSAGEFORMNAME, row.ROUTENAME);
    const kept =
      type &&
      form &&
      row.NDC_EXCLUDE_FLAG !== "E" &&
      !/\[hp_|\[kp_/i.test(row.ACTIVE_INGRED_UNIT) &&
      !/\bSPF\b|sunscreen/i.test(row.PROPRIETARYNAME) &&
      !row.SUBSTANCENAME.split(/;\s*/).some((substance) => NOT_LISTED.test(substance));
    if (!kept) {
      add(code, "");
      continue;
    }
    let name = written(`${row.PROPRIETARYNAME} ${row.PROPRIETARYNAMESUFFIX}`);
    // Two releases of one drug aren't the same medicine, and the directory says it in the form.
    if (type === "prescription" && !RELEASE.test(name))
      name += /EXTENDED RELEASE/.test(row.DOSAGEFORMNAME)
        ? " ER"
        : /DELAYED RELEASE/.test(row.DOSAGEFORMNAME)
          ? " DR"
          : "";
    const strength = row.SUBSTANCENAME.includes(";")
      ? ""
      : strengthOf(row.ACTIVE_NUMERATOR_STRENGTH, row.ACTIVE_INGRED_UNIT);
    const line = [name.slice(0, 80), strength, form, type].join("\t");
    add(code, line);
  }
  // A barcode's digits don't say where the product's end, so a code another product's (one left out
  // included) equals or starts with names no one product.
  const shared = new Set(
    [...byCode.keys()].filter((code) => code.length === 9 && byCode.has(code.slice(0, 8))),
  );
  const starts = new Set([...shared].map((code) => code.slice(0, 8)));
  return [...byCode]
    .filter(([code, lines]) => lines.size === 1 && !lines.has("") && !shared.has(code) && !starts.has(code))
    .map(([code, [line]]) => `${code}\t${line}`)
    .sort();
}

/** The directory's file as rows. */
export const directoryRows = (text) => {
  const [head, ...lines] = text.split(/\r?\n/).filter(Boolean);
  const names = head.split("\t");
  return lines.map((line) => {
    const cells = line.split("\t");
    return Object.fromEntries(names.map((name, i) => [name, cells[i] ?? ""]));
  });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [products, dated] = process.argv.slice(2);
  if (!products || !/^\d{4}-\d\d-\d\d$/.test(dated ?? "")) {
    console.error("usage: buildBarcodes.mjs <product.txt> <YYYY-MM-DD>");
    process.exit(64);
  }
  const lines = barcodeLines(directoryRows(readFileSync(products, "latin1")));
  const packed = gzipSync(`# FDA NDC directory, ${dated}\n${lines.join("\n")}\n`, { level: 9 });
  writeFileSync(OUT, packed);
  console.log(`${lines.length} products, ${(packed.length / 1e6).toFixed(2)} MB`);
}
