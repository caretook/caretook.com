import { foldSearchText } from "../search/search";
import { servingInNumbers } from "./servingInNumbers";

/**
 * A strength by what it says, however it is spaced: "10mg" is "10 MG", "1,000 mcg" is "1000 mcg". A comma before
 * one or two digits is a decimal's, as Spanish writes it: "2,5 mg" is "2.5 mg", never "25 mg". What it is in may be in words: "5 mg/One tablet" is "5 mg/1 tablet". The one rule for whether
 * two strengths are the same.
 */
export const strengthKey = (strength: string | null | undefined) =>
  servingInNumbers(foldSearchText(strength ?? ""))
    // "1,000" is a thousand, "1,000,000" a million; "0,125" is a decimal, for no number of thousands starts with a nought.
    .replace(/(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?!\d)/g, (amount) => amount.replaceAll(",", ""))
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/[\s,]+/g, "")
    // "20 mg/1 mL" is "20 mg/mL".
    .replace(/\/1(?=[a-z]+$)/, "/");
