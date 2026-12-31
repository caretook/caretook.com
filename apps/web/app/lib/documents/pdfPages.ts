import type { PDFDocumentProxy } from "pdfjs-dist";

import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import dingbats from "pdfjs-dist/standard_fonts/FoxitDingbats.pfb?url";
import symbols from "pdfjs-dist/standard_fonts/FoxitSymbol.pfb?url";
import jbig2 from "pdfjs-dist/wasm/jbig2.wasm?url";
import openjpeg from "pdfjs-dist/wasm/openjpeg.wasm?url";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// A stored PDF's pages, drawn on the device (pdf.js), for the file's sheet. Loaded with the PDF reader's chunk
// (lib/scan/webPdf.ts gives it out), so the package is in one chunk. Everything it needs is a file of ours, asked
// for only when a page needs it: nothing of the PDF leaves the device, and nothing is kept.

/** What some pages need: a fax's and a scanner's pictures, and the ticks and signs a phone has no font for. */
const FILES: Record<string, string> = {
  "jbig2.wasm": jbig2,
  "openjpeg.wasm": openjpeg,
  "FoxitDingbats.pfb": dingbats,
  "FoxitSymbol.pfb": symbols,
};

/**
 * `onTextLost`: the page asked for a letter table (a CMap) that isn't here, so pdf.js leaves out what it is needed
 * for. They are for East Asian text whose PDF doesn't bring its own, about 1 MB in all.
 */
const ownFiles = (onTextLost: () => void) =>
  class {
    async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
      try {
        const url = FILES[filename];
        if (!url) throw new Error("not one of ours");
        const answer = await fetch(url);
        if (!answer.ok) throw new Error(`answered ${answer.status}`);
        return new Uint8Array(await answer.arrayBuffer());
      } catch (error) {
        // The file is the reader's own, never the person's.
        console.warn(`The PDF reader goes on without ${filename}`, (error as Error).message);
        if (kind === "cMapUrl") onTextLost();
        throw error;
      }
    }
  };

/** The most points a drawn page has, about 32 MB of memory: a phone's browser drops the page over many more. */
const MOST_POINTS = 8_000_000;

export type PdfPages = {
  count: number;
  /** How wide page `index` is for its height. */
  shape: (index: number) => Promise<number>;
  /** Page `index` drawn `width` points across, or as near as memory allows; null once `stop` ended it. */
  draw: (index: number, width: number, stop: AbortSignal) => Promise<HTMLCanvasElement | null>;
  close: () => void;
};

/**
 * The PDF open to be drawn. Rejects for one that is locked, broken or has no page. `onTextLost`: a page was drawn
 * that may lack some of its text.
 */
export async function openPdfPages(file: Blob, onTextLost: () => void): Promise<PdfPages> {
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    BinaryDataFactory: ownFiles(onTextLost),
    useWorkerFetch: false,
    // Its drawing worker would be one more file, for pages that are few.
    disableWorkerRendering: true,
    enableXfa: false,
    verbosity: 0,
  });
  const close = () => void task.destroy().catch(() => undefined);
  let pdf: PDFDocumentProxy;
  try {
    pdf = await task.promise;
    if (!pdf.numPages) throw new Error("The PDF has no page");
  } catch (error) {
    close();
    throw error;
  }
  return {
    count: pdf.numPages,
    shape: async (index) => {
      const { width, height } = (await pdf.getPage(index + 1)).getViewport({ scale: 1 });
      return width / height;
    },
    draw: async (index, width, stop) => {
      const page = await pdf.getPage(index + 1);
      if (stop.aborted) return null;
      const own = page.getViewport({ scale: 1 });
      const scale = Math.min(width / own.width, Math.sqrt(MOST_POINTS / (own.width * own.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const drawing = page.render({ canvas, viewport });
      const end = () => drawing.cancel();
      stop.addEventListener("abort", end, { once: true });
      try {
        await drawing.promise;
        return canvas;
      } catch (error) {
        if (stop.aborted) return null;
        throw error;
      } finally {
        stop.removeEventListener("abort", end);
      }
    },
    close,
  };
}
