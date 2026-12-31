import type { PdfPages } from "~/lib/documents/pdfPages";

import { profilePages } from "@caretook/data/i18n";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FullFrame } from "~/components/scan/FullFrame";
import { Loading } from "~/components/ui";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { useText } from "~/lib/i18n/useText";
import { Enlarge } from "./Enlarge";

/** How far the pages enlarge, and how far a double tap does: as a photo (`PhotoFull`). */
const MOST = 6;
const DOUBLE_TAP = 2.5;
/** A letter page's shape, until a page's own is known. */
const LETTER = 8.5 / 11;

/** The device's own points in so many of the page's. */
const sharp = (width: number) => Math.round(width * window.devicePixelRatio);

/**
 * One page, drawn as large as `width` (the device's points) and shown as `look` says. A page drawn anew at
 * another size stands in for the old one only once it is there, so nothing blinks.
 */
function Drawn({
  pdf,
  index,
  width,
  look,
  onDrawn,
  onFail,
}: {
  pdf: PdfPages;
  index: number;
  width: number;
  look: string;
  onDrawn?: () => void;
  onFail: (error: unknown) => void;
}) {
  const place = useRef<HTMLSpanElement>(null);
  const told = useRef({ onDrawn, onFail });
  useLayoutEffect(() => {
    told.current = { onDrawn, onFail };
  });
  useEffect(() => {
    if (!width) return;
    const stop = new AbortController();
    pdf.draw(index, width, stop.signal).then(
      (canvas) => {
        if (!canvas || stop.signal.aborted) return;
        canvas.className = look;
        place.current?.replaceChildren(canvas);
        told.current.onDrawn?.();
      },
      (error: unknown) => !stop.signal.aborted && told.current.onFail(error),
    );
    return () => stop.abort();
  }, [pdf, index, width, look]);
  return <span ref={place} className="block size-full" />;
}

/**
 * The PDF open to be drawn: null while it opens, `failed` where it can't be. Closed with the sheet. `textLost`: a page
 * drawn so far may lack some of its text.
 */
function usePdf(file: Blob) {
  const [state, setState] = useState<{ file: Blob; pdf: PdfPages | "failed" } | null>(null);
  const [lost, setLost] = useState<Blob | null>(null);
  useEffect(() => {
    let over = false;
    let open: PdfPages | null = null;
    optionalChunk(() => import("~/lib/scan/webPdf"))
      .then(({ openPdfPages }) => openPdfPages(file, () => !over && setLost(file)))
      .then(
        (pdf) => {
          if (over) return pdf.close();
          open = pdf;
          setState({ file, pdf });
        },
        (error: unknown) => {
          if (over) return;
          console.error("Couldn't open the PDF to show it", (error as Error | undefined)?.name);
          setState({ file, pdf: "failed" });
        },
      );
    return () => {
      over = true;
      open?.close();
    };
  }, [file]);
  const fail = useCallback(
    (error: unknown) => {
      console.error("Couldn't draw a page of the PDF", (error as Error | undefined)?.name);
      setState({ file, pdf: "failed" });
    },
    [file],
  );
  return { pdf: state?.file === file ? state.pdf : null, fail, textLost: lost === file };
}

/**
 * A stored PDF in its file's sheet: its first page as a photo is shown, and how many there are. A tap opens every
 * page over the whole screen, or with `newTab` (the website: its URL) the PDF in a tab. `unread`: what stands there for one
 * that can't be drawn (locked, broken).
 */
export function PdfView({
  file,
  name,
  newTab,
  unread,
}: {
  file: Blob;
  name: string;
  newTab: string | null;
  unread: React.ReactNode;
}) {
  const t = useText(profilePages);
  const { pdf, fail, textLost } = usePdf(file);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const [noFirst, setNoFirst] = useState(false);
  const [full, setFull] = useState(false);
  const ready = pdf !== null && pdf !== "failed";
  useLayoutEffect(() => {
    if (ready && box.current) setWidth(sharp(box.current.clientWidth));
  }, [ready]);
  if (pdf === "failed") return unread;
  const first =
    pdf &&
    (noFirst ? (
      <span className="border-base-300 block rounded-lg border p-4 pe-14 text-start">
        {t("documents.view.pageFailed")}
      </span>
    ) : (
      <Drawn
        pdf={pdf}
        index={0}
        width={width}
        look="border-base-300 bg-base-300/40 max-h-[70vh] w-full rounded-lg border object-contain"
        onDrawn={() => setDrawn(true)}
        // The other pages may well be fine: the way to them stays.
        onFail={(error) => {
          if (pdf.count === 1) return fail(error);
          console.error("Couldn't draw the PDF's first page", (error as Error | undefined)?.name);
          setNoFirst(true);
          setDrawn(true);
        }}
      />
    ));
  const label = t("documents.view.enlarge", { name });
  return (
    <div ref={box} data-document-pdf={drawn ? "drawn" : "drawing"}>
      {!drawn && <Loading label={t("documents.view.opening")} data-document-opening="" />}
      {/* Drawn out of sight first: the mark never stands on nothing. */}
      <div className={drawn ? undefined : "sr-only"} inert={!drawn}>
        {newTab ? (
          <Enlarge label={label} href={newTab}>
            {first}
          </Enlarge>
        ) : (
          <Enlarge label={label} onOpen={() => setFull(true)}>
            {first}
          </Enlarge>
        )}
      </div>
      {drawn && pdf && pdf.count > 1 && (
        <p className="text-muted mt-1 text-sm" data-document-pages={pdf.count}>
          {t("documents.view.pages", { pages: pdf.count })}
        </p>
      )}
      {drawn && textLost && (
        <p className="mt-1 text-sm" data-document-text-lost="">
          {t("documents.view.textLost")}
        </p>
      )}
      {full && pdf && <PdfFull pdf={pdf} name={name} textLost={textLost} onClose={() => setFull(false)} />}
    </div>
  );
}

/**
 * Every page over the whole screen, one under another: one finger scrolls, two enlarge, a double tap goes in and
 * out. The browser scrolls and only the enlarging is ours, so it moves as every other page does. Only the pages
 * near the screen are drawn, and they are drawn sharp again once the fingers are off.
 */
function PdfFull({
  pdf,
  name,
  textLost,
  onClose,
}: {
  pdf: PdfPages;
  name: string;
  textLost: boolean;
  onClose: () => void;
}) {
  const t = useText(profilePages);
  const scroller = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const scale = useRef(1);
  const [shown, setShown] = useState(1);
  const [width, setWidth] = useState(0);

  const redraw = useCallback(() => {
    if (!scroller.current) return;
    setWidth(sharp(scroller.current.clientWidth * scale.current));
    setShown(scale.current);
  }, []);
  /** To `next` times the screen's width, what lies at `x`, `y` staying there. */
  const enlarge = useCallback((next: number, x: number, y: number) => {
    const [box, pages] = [scroller.current, column.current];
    if (!box || !pages) return;
    scale.current = Math.min(MOST, Math.max(1, next));
    const was = pages.getBoundingClientRect();
    pages.style.width = `${scale.current * 100}%`;
    const now = pages.getBoundingClientRect();
    box.scrollLeft += now.left + ((x - was.left) / was.width) * now.width - x;
    box.scrollTop += now.top + ((y - was.top) / was.height) * now.height - y;
  }, []);

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    let last: { apart: number; x: number; y: number } | null = null;
    const two = ({ touches: [a, b] }: TouchEvent) =>
      a && b
        ? {
            apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
            x: (a.clientX + b.clientX) / 2,
            y: (a.clientY + b.clientY) / 2,
          }
        : null;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      last = two(e);
    };
    const move = (e: TouchEvent) => {
      const now = two(e);
      if (!last || !now) return;
      e.preventDefault();
      box.scrollLeft -= now.x - last.x;
      box.scrollTop -= now.y - last.y;
      if (last.apart > 0) enlarge(scale.current * (now.apart / last.apart), now.x, now.y);
      last = now;
    };
    const end = () => {
      if (last) redraw();
      last = null;
    };
    // Not React's, which can't keep the browser from scrolling under two fingers.
    box.addEventListener("touchstart", start, { passive: false });
    box.addEventListener("touchmove", move, { passive: false });
    box.addEventListener("touchend", end);
    box.addEventListener("touchcancel", end);
    // Its first size, and a phone turned on its side.
    const sizes = new ResizeObserver(redraw);
    sizes.observe(box);
    return () => {
      box.removeEventListener("touchstart", start);
      box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", end);
      box.removeEventListener("touchcancel", end);
      sizes.disconnect();
    };
  }, [enlarge, redraw]);

  return (
    <FullFrame
      label={name}
      close={t("documents.view.closeFull")}
      onPage
      onClose={onClose}
      data-document-full={shown.toFixed(2)}
    >
      {/* The pages scroll under a strip of their own: never behind the clock or the X. */}
      <div className="size-full pt-[calc(max(env(safe-area-inset-top),0.5rem)+3.25rem)]">
        {textLost && (
          <p className="absolute start-4 end-16 top-[max(env(safe-area-inset-top),0.5rem)] flex h-11 items-center text-sm leading-tight">
            {t("documents.view.textLost")}
          </p>
        )}
        <div
          ref={scroller}
          data-document-scroller=""
          className="flex size-full touch-pan-x touch-pan-y overflow-auto overscroll-contain pb-[env(safe-area-inset-bottom)] outline-none"
          onDoubleClick={(e) => {
            enlarge(scale.current > 1 ? 1 : DOUBLE_TAP, e.clientX, e.clientY);
            redraw();
          }}
        >
          <div ref={column} className="my-auto w-full shrink-0">
            {Array.from({ length: pdf.count }, (_, index) => (
              <FullPage
                key={index}
                pdf={pdf}
                index={index}
                width={width}
                label={t("documents.view.page", { page: index + 1, pages: pdf.count })}
                failed={t("documents.view.pageFailed")}
              />
            ))}
          </div>
        </div>
      </div>
    </FullFrame>
  );
}

/** One page's place, as large as the page, and the page in it while it is near the screen. */
function FullPage({
  pdf,
  index,
  width,
  label,
  failed,
}: {
  pdf: PdfPages;
  index: number;
  width: number;
  label: string;
  failed: string;
}) {
  const place = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [shape, setShape] = useState(LETTER);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const own = place.current;
    if (!own) return;
    const watch = new IntersectionObserver(([seen]) => setNear(!!seen?.isIntersecting), {
      // What clips them: with any other root the margin counts for nothing.
      root: own.closest("[data-document-scroller]"),
      rootMargin: "100% 0px",
    });
    watch.observe(own);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let over = false;
    pdf.shape(index).then(
      (own) => !over && setShape(own),
      () => !over && setBroken(true),
    );
    return () => {
      over = true;
    };
  }, [near, pdf, index]);
  return (
    <div
      ref={place}
      role="img"
      aria-label={broken ? `${label}. ${failed}` : label}
      className="mb-[2%] w-full bg-white last:mb-0"
      style={{ aspectRatio: shape }}
      data-document-page={index + 1}
    >
      {broken ? (
        <p className="p-4 text-black">{failed}</p>
      ) : (
        near && (
          <Drawn
            pdf={pdf}
            index={index}
            width={width}
            look="block size-full"
            onFail={(error) => {
              console.error("Couldn't draw a page of the PDF", (error as Error | undefined)?.name);
              setBroken(true);
            }}
          />
        )
      )}
    </div>
  );
}
