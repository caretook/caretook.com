import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { booklet, frame } from "@caretook/data/i18n";
import { isManagerRole } from "@caretook/data/permissions";
import { ListChecks, Printer } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import {
  HoldPrintProvider,
  LandscapeHint,
  usePrint,
  usePrintFoot,
  usePrintWhenReady,
} from "~/components/print/controls";
import { HelpPageLink, PageBack } from "~/components/shell";
import { Button, CheckField, EmptyState, Message, TITLE_PAGE, TITLE_SECTION } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { BOOKLET_PAGES_PARAM, bookletSelection, pageText, pagesParam } from "~/lib/booklet/booklet";
import { bookletPageIn } from "~/lib/booklet/bookletLink";
import { sheetFromBooklet } from "./sheet/fromBooklet";
import { bookletOriginFromState } from "~/lib/booklet/bookletOrigin";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useSheetOwner } from "./BookletPageHeader";
import { BOOKLET_PAGES } from "./pages";
import { SheetCodesProvider, useSheetCodes } from "./useSheetCodes";

// Shared by web + native. `…/booklet`: the group's printable care booklet, a
// page of its own (the group menu and pages' Print open it),
// every booklet page the member gets (`pages/`, in order), each on its own
// landscape sheet of paper. A checklist picks which print (`?pages=`; all with none
// given), then Print (`usePrint`). Read from the device's copy and kept
// live, so it opens and prints offline. In print only the ticked pages show:
// the frame and the controls are `print:hidden`, and app.css's print block
// makes it black on white.

export const meta = () => [{ title: pageTitle(textOf(booklet)("setup.meta")) }];

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  // The moment the booklet opened: every page prints as of it.
  const now = new Date();
  const pages = BOOKLET_PAGES.filter((p) => p.visible(group.role));
  const rows = await Promise.all(pages.map((p) => p.load(db, params.groupId, now)));
  const initial: Record<string, unknown> = Object.fromEntries(pages.map((p, i) => [p.id, rows[i]]));
  return { now, initial };
}

/** Live queries keep the pages current and ticking changes only the search, so nothing reruns the loader but another group. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (currentUrl.pathname === nextUrl.pathname) return false;
  return defaultShouldRevalidate;
}

export default function Booklet({ loaderData, params }: Route.ComponentProps) {
  const { now, initial } = loaderData;
  const group = useGroup();
  const t = useText(booklet);
  const words = useWords();
  const navigate = useNavigate();
  const location = useLocation();
  // Read from the entry shown, not kept from the first one: the group menu opens the booklet over itself.
  const state = location.state as unknown;
  // No link of the app's opened it. Not judged by the entry's key: a page load gives the first one a key too.
  const openedFirst = bookletPageIn(state) === null;
  const origin = bookletOriginFromState(params.groupId, state, words);
  const frameText = useText(frame);
  const [search] = useSearchParams();
  // On every sheet, so one that runs over, or comes loose, still says whose it is and when it was printed.
  const { name, printed: printedDay } = useSheetOwner(now);
  const foot = { start: name, end: printedDay };
  usePrintFoot(foot);
  const { print: printNow, busy, error } = usePrint({ foot, landscape: true });
  const codes = useSheetCodes(params.groupId);
  const { check: checkCodes, printed: codesPrinted } = codes;
  const printChecked = useCallback(() => {
    checkCodes();
    printNow();
    codesPrinted();
  }, [checkCodes, printNow, codesPrinted]);
  const { hold, print: printReady, waiting, cancel: cancelReady } = usePrintWhenReady(printChecked);
  const print = () => {
    // With no sheet that has one, straight from the tap, which a phone's browser may ask of a print.
    if (!codes.wanted()) return printReady();
    void codes.prepare().then((ready) => {
      if (ready) printReady();
    });
  };
  const cancel = () => {
    codes.cancel();
    cancelReady();
  };
  // Only pages loaded as it opened (a role changed since adds none).
  const selection = bookletSelection(BOOKLET_PAGES, group.role, search.get(BOOKLET_PAGES_PARAM)).filter(
    (s) => s.page.id in initial,
  );
  const ticked = selection.filter((s) => s.selected);
  // What every page is told is printing (the cover lists them).
  const printed = ticked.map(({ page }) => ({ id: page.id, ...pageText(page, words) }));
  // The ticks last asked for, until `?pages=` shows them: a tick made before
  // the previous one's navigation commits builds on it, not on this render's
  // URL, so neither is lost.
  const asked = useRef<string[] | null>(null);
  const param = search.get(BOOKLET_PAGES_PARAM);
  useEffect(() => {
    if (asked.current && pagesParam(asked.current) === param) asked.current = null;
  }, [param]);
  const ask = (next: string[]) => {
    asked.current = next;
    // Nothing left to print.
    if (!next.length) cancel();
    void navigate(appUrls.booklet(params.groupId, next), {
      replace: true,
      preventScrollReset: true,
      state,
    });
  };
  const ids = selection.map((s) => s.page.id);
  const tick = (id: string, on: boolean) => {
    const before = asked.current ?? ticked.map((s) => s.page.id);
    ask(ids.filter((pid) => (pid === id ? on : before.includes(pid))));
  };
  const anyTicked = ticked.length > 0;

  return (
    <main
      className="mx-auto max-w-4xl space-y-4 px-4 py-5 print:max-w-none print:space-y-0 print:p-0"
      data-print-page=""
    >
      <div className="space-y-4 print:hidden" data-booklet-controls="">
        <PageBack
          to={origin?.url ?? appUrls.timeline(params.groupId)}
          label={origin?.label ?? (openedFirst ? frameText("sections.timeline") : t("setup.back"))}
          // Back to the page it was opened from (the group menu, a page's Print, a print page),
          // a step back in history, named; opened first (a bookmark, a new tab), the timeline.
          // From a page it has no name for (a record's, on a wide screen), it says only "Back".
          onClick={(event) => {
            if (openedFirst) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
              return;
            event.preventDefault();
            void navigate(-1);
          }}
        />
        <h1 data-page-title="" className={TITLE_PAGE}>
          {t("setup.title")}
        </h1>
        <fieldset className="space-y-3" data-booklet-checklist="">
          <legend className={`${TITLE_SECTION} mb-2`}>{t("setup.pagesToPrint")}</legend>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => ask(anyTicked ? [] : ids)}
            data-booklet-pick-all=""
          >
            {anyTicked ? t("setup.unselectAll") : t("setup.selectAll")}
          </Button>
          {selection.map(({ page, selected }) => (
            <Fragment key={page.id}>
              <CheckField
                label={pageText(page, words).title}
                help={pageText(page, words).purpose}
                checked={selected}
                onChange={(e) => tick(page.id, e.currentTarget.checked)}
                data-booklet-pick={page.id}
              />
              {page.id === "timeline" && isManagerRole(group.role) && (
                <Button
                  variant="outlined"
                  size="sm"
                  icon={ListChecks}
                  to={appUrls.timelineSheet(
                    params.groupId,
                    ticked.map((s) => s.page.id),
                  )}
                  state={sheetFromBooklet(state)}
                  // In line with the words of the row above, past its box.
                  className="ms-9"
                  data-booklet-choose-sheet=""
                >
                  {t("timelineSheet.choose")}
                </Button>
              )}
            </Fragment>
          ))}
        </fieldset>
        <LandscapeHint />
        <Message tone="error">{error}</Message>
        <Message tone="warning">{codes.failed ? t("setup.noCodes") : null}</Message>
        {/* The controls' foot: Print far right, the help link beside it, under it where both don't fit. Print is
            first, so the order read out is the one seen where they wrap. */}
        <div className="flex flex-row-reverse flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant="primary"
            size="sm"
            icon={Printer}
            disabled={!anyTicked}
            busy={busy || waiting || codes.preparing}
            onClick={print}
          >
            {t("setup.print")}
          </Button>
          <HelpPageLink page="booklet" className="me-auto" />
        </div>
      </div>
      {!anyTicked && <EmptyState>{t("setup.nonePicked")}</EmptyState>}
      <SheetCodesProvider value={codes.pages}>
        <HoldPrintProvider value={hold}>
          {ticked.map(({ page }, i) => (
            <div
              key={page.id}
              className={`[page:weekly] print:mx-auto print:w-[254mm] ${i > 0 ? "print:break-before-page" : ""}`.trim()}
              data-booklet-page={page.id}
            >
              <page.Sheet groupId={params.groupId} initial={initial[page.id]} now={now} pages={printed} />
            </div>
          ))}
        </HoldPrintProvider>
      </SheetCodesProvider>
    </main>
  );
}
