import type { SheetShown } from "~/lib/booklet/sheetShown";
import type { SheetCode } from "./SheetFrame";

import { newSheetCode } from "@caretook/data/domain";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { PRINT_WAIT_MS } from "~/components/print/controls";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { savePrintedSheets } from "~/lib/booklet/printedSheets.sync";
import { nativePlatform } from "~/lib/native/platform";
import { getSync } from "~/lib/sync";

// The codes on the sheets made to be scanned. Each press of Print gives every such page a new code, saves what the
// page shows under it, and only then prints: the codes must be on the page before the phone's dialog opens, which
// runs no more of the page's code. Once the person is back on the page the codes come off it again: the browser's own
// menu prints the sheets without any, never a code twice.

/** How long after a print is called a touch may still be one from before its dialog was up. */
const DIALOG_UP_MS = 1000;
/** What tells that the person is back on the page: a print's dialog lets none of it through. */
const BACK_ON_PAGE = ["pointerdown", "pointermove", "keydown"] as const;

type Kind = SheetShown["kind"];
/** A page's code, and what it showed when its record was saved. */
type Given = SheetCode & { shown: string };

type SheetCodesPages = {
  codes: Partial<Record<Kind, Given>>;
  /** A page says what it shows now; the function returned takes it back. */
  show: (page: SheetShown) => () => void;
};
const SheetCodes = createContext<SheetCodesPages>({ codes: {}, show: () => () => undefined });
export const SheetCodesProvider = SheetCodes.Provider;

const loadQr = () => optionalChunk(() => import("~/lib/booklet/sheetQr"));
/** What draws the codes, waited for no longer than a print waits for its photos. */
const qrInTime = () => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("What draws the codes didn't load in time")), PRINT_WAIT_MS);
  });
  return Promise.race([loadQr(), late]).finally(() => clearTimeout(timer));
};

/**
 * A page's side: tells Print what the page shows, and gives its code. Null before a print, and once the page shows
 * something else than was saved with the code.
 */
export function useSheetCode(page: SheetShown): SheetCode | null {
  const { codes, show } = useContext(SheetCodes);
  useEffect(() => show(page), [show, page]);
  const shown = useMemo(() => JSON.stringify(page), [page]);
  const given = codes[page.kind];
  return given?.shown === shown ? given : null;
}

/** The booklet's side. */
export function useSheetCodes(groupId: string) {
  const shown = useRef(new Map<Kind, SheetShown>());
  const [codes, setCodes] = useState<SheetCodesPages["codes"]>({});
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The print being prepared; one called off is no longer it. */
  const current = useRef<object | null>(null);
  /** The codes on the page, for `check`, which is called outside a render. */
  const onPage = useRef<SheetCodesPages["codes"]>({});
  /** Stops waiting for the person to be back from the last print. */
  const settled = useRef<(() => void) | null>(null);
  /** Calls off the print being prepared; codes already on the page, printed or not, come off it. */
  const cancel = useCallback(() => {
    current.current = null;
    settled.current?.();
    onPage.current = {};
    setCodes({});
  }, []);
  // Left while the codes are made: nothing prints on the next page.
  useEffect(() => cancel, [cancel]);

  const show = useCallback((page: SheetShown) => {
    // Ready before the press. A failure is said then.
    loadQr().catch(() => undefined);
    shown.current.set(page.kind, page);
    return () => {
      if (shown.current.get(page.kind) === page) shown.current.delete(page.kind);
    };
  }, []);

  /** New codes, saved and on the page; without them when that fails. False: called off, or already under way. */
  const prepare = async (): Promise<boolean> => {
    if (current.current) return false;
    settled.current?.();
    const print = {};
    current.current = print;
    setPreparing(true);
    setFailed(false);
    const pages = [...shown.current.values()];
    let given: SheetCodesPages["codes"] = {};
    let saved = false;
    try {
      const { sheetQr: qr } = await qrInTime();
      const made = pages.map((page) => ({
        page,
        code: newSheetCode((size) => crypto.getRandomValues(new Uint8Array(size))),
      }));
      const result = await savePrintedSheets(
        getSync(),
        groupId,
        made.map(({ page, code }) => ({ ...page, code })),
      );
      saved = result.ok;
      if (saved)
        given = Object.fromEntries(
          made.map(({ page, code }) => [page.kind, { code, qr, shown: JSON.stringify(page) }]),
        );
      else console.error("Print: the sheets' record was refused", result);
    } catch (error) {
      console.error("Print: the sheets have no codes", error);
    }
    const wanted = current.current === print;
    if (wanted) current.current = null;
    onPage.current = given;
    // On the page before this returns.
    flushSync(() => {
      setCodes(given);
      setFailed(!saved);
      setPreparing(false);
    });
    return wanted;
  };

  /** Just before the print: a page that changed since its record was saved has lost its code, and the line says so. */
  const check = useCallback(() => {
    for (const page of shown.current.values())
      if (onPage.current[page.kind]?.shown !== JSON.stringify(page)) setFailed(true);
  }, []);

  /**
   * Just after the print: takes the codes off once its dialog has gone. Not before, and not by the browser's
   * `afterprint`: a phone's dialog may still be up then, and draws the page again when its paper is changed. In the
   * apps nothing but Print prints the page, and each Print makes new codes.
   */
  const printed = useCallback(() => {
    settled.current?.();
    if (nativePlatform() !== "web" || !Object.keys(onPage.current).length) return;
    const back = () => {
      stop();
      onPage.current = {};
      // Before the browser's own print, which the same key may ask for.
      flushSync(() => setCodes({}));
    };
    const timer = setTimeout(() => {
      for (const type of BACK_ON_PAGE) window.addEventListener(type, back, { capture: true });
    }, DIALOG_UP_MS);
    const stop = () => {
      clearTimeout(timer);
      for (const type of BACK_ON_PAGE) window.removeEventListener(type, back, { capture: true });
      settled.current = null;
    };
    settled.current = stop;
  }, []);

  return {
    pages: useMemo(() => ({ codes, show }), [codes, show]),
    wanted: () => shown.current.size > 0,
    prepare,
    check,
    printed,
    cancel,
    preparing,
    failed,
  };
}
