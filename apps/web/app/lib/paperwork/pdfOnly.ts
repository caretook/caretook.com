import { isWebsite } from "~/lib/native/platform";
import { PDF_ACCEPT } from "~/lib/scan/readStill";

// On the website a paper is PDFs only, at any width and in a phone's browser too; the apps take photos, an old
// phone's that can't scan as well. Papers kept with photos stay as they are, and the server takes both.

/** Whether a paper's files are PDFs only here. */
export const papersPdfOnly = isWebsite;

/** Whether a picked file calls itself a PDF. What it really is, its bytes say when it is read or stored. */
export const saysPdf = ({ type, name }: File) =>
  type ? type === PDF_ACCEPT : name.toLowerCase().endsWith(".pdf");
