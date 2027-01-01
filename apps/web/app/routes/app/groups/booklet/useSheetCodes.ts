import type { SheetShown } from "~/lib/booklet/sheetShown";
import type { SheetCode } from "./SheetFrame";

import { newSheetCode } from "@caretook/data/domain";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { savePrintedSheets } from "~/lib/booklet/printedSheets.sync";
import { getSync } from "~/lib/sync";

// The codes on the sheets made to be scanned. Each press of Print gives every such page a new code, saves what the
// page shows under it, and only then prints: the codes must be on the page before the phone's dialog opens, which
// runs no more of the page's code.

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
    const print = {};
    current.current = print;
    setPreparing(true);
    setFailed(false);
    const pages = [...shown.current.values()];
    let given: SheetCodesPages["codes"] = {};
    let saved = false;
    try {
      const { sheetQr: qr } = await loadQr();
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
    // On the page before this returns.
    flushSync(() => {
      setCodes(given);
      setFailed(!saved);
      setPreparing(false);
    });
    return wanted;
  };

  return {
    pages: useMemo(() => ({ codes, show }), [codes, show]),
    wanted: () => shown.current.size > 0,
    prepare,
    cancel: () => {
      current.current = null;
    },
    preparing,
    failed,
  };
}
