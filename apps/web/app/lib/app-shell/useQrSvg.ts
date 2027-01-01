import { useEffect, useState } from "react";
import { optionalChunk } from "./optionalChunk";

/**
 * `text` as a QR code's SVG: undefined while its maker loads (or with no
 * `text`), null if it can't (`optionalChunk`: without reloading the page,
 * which would lose what is on it). Whoever shows the code changes its words
 * on null, so nothing tells people to scan a code that isn't there.
 */
export function useQrSvg(text: string | null) {
  const [svg, setSvg] = useState<string | null>();
  useEffect(() => {
    if (text === null) return;
    let current = true;
    const show = (made: string | null) => {
      if (current) setSvg(made);
    };
    optionalChunk(() => import("~/lib/core/qrSvg"))
      .then(({ qrSvg }) => qrSvg(text))
      .then(show, () => show(null));
    return () => {
      current = false;
    };
  }, [text]);
  return svg;
}

/** The SVG as an image's address. */
export const qrSrc = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
