import type { Language } from "@caretook/data/language";

import { Menu, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink } from "react-router";

import { FullLogo } from "~/components/brand";
import { Collapse, IconButton } from "~/components/ui/plain";
import { BAND_PAGE, CONTAINER, HEADER_SURFACE } from "../sections/look";
import { useSiteLanguage } from "../site/language";
import { MARKETING_LINKS, MARKETING_PAGES, pagePath, waitlistPath } from "../site/pages";
import { FRAME_WORDS } from "./frameWords";
import { useWaitlistLink } from "./waitlistLink";

const HEADER_PAGES = MARKETING_PAGES.filter((p) => "header" in p && p.header);

/** The menu panel's fade, beside `Collapse`'s slide. */
const FADE =
  "motion-safe:transition-opacity motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease)";

/** A header link that marks no current page. */
const PLAIN_LINK = "rounded-2xl px-3 py-2 font-medium hover:bg-base-200 max-[900px]:px-2";

const HEADER = `sticky top-0 z-30 ${HEADER_SURFACE}`;

/**
 * Where each language's header shows its pages in a row rather than behind the menu button, and how
 * tight the row is. English's row fits from `md` (tighter up to 900 px). Spanish's words are longer:
 * its row, always the tight one, fits only once the container is at its full width (1152 px,
 * `max-w-6xl`); below that it keeps the phone menu. No link wraps: a row too wide scrolls sideways,
 * which the header's tests catch.
 */
const ROW: Record<Language, { nav: string; demo: string; menu: string; link: string; text: string }> = {
  en: {
    nav: "md:flex gap-2.5 max-[900px]:gap-1",
    demo: "md:block",
    menu: "md:hidden",
    link: "px-3 max-[900px]:px-2",
    text: "max-[900px]:text-base",
  },
  es: {
    nav: "min-[1152px]:flex gap-1",
    demo: "min-[1152px]:block text-base",
    menu: "min-[1152px]:hidden",
    link: "px-2",
    text: "text-base",
  },
};

/** A link in the header's row: never on two lines. */
const ROW_LINK = "rounded-2xl py-2 font-medium whitespace-nowrap hover:bg-base-200";

/** The wordmark, linking home; on the demo build named by the logo's own text, which says it's the demo. */
function HomeLink() {
  const language = useSiteLanguage();
  return (
    <Link
      to={pagePath("home", language)}
      className="mr-auto rounded-field"
      aria-label={import.meta.env.DEMO_BUILD ? undefined : FRAME_WORDS[language].header.homeLabel}
    >
      <FullLogo />
    </Link>
  );
}

/** The site's header; on the demo build only the wordmark and a link to caretook.com (no pages, Sign in or menu). */
export function MarketingHeader({ waitlist = true }: { waitlist?: boolean }) {
  // `DEMO_BUILD` is a literal at build: each build holds only its own header.
  return import.meta.env.DEMO_BUILD ? <DemoHeader /> : <SiteHeader waitlist={waitlist} />;
}

function DemoHeader() {
  const { mainSite } = FRAME_WORDS[useSiteLanguage()].footer;
  return (
    <header className={HEADER}>
      <div className={`${CONTAINER} flex min-h-16 flex-wrap items-center gap-x-2 py-1`}>
        <HomeLink />
        {/* At large text on a phone it wraps below the wordmark, still at the right. */}
        <a href={MARKETING_LINKS.mainSite} className={`ml-auto ${PLAIN_LINK}`}>
          {mainSite}
        </a>
      </div>
    </header>
  );
}

/**
 * The marketing header: the wordmark, the header pages, Sign in, Try a demo and Join the waitlist (left out when
 * `waitlist` is false), in the page's
 * language (a page not written in it is linked at its English address; the browser's language picks the page, there is no switch). Below the language's row width (`ROW`) the pages and Sign in move into a disclosure menu: a
 * button with `aria-expanded` that slides and fades open a panel under the
 * header (`Collapse`; at once under "reduce motion"). It traps nothing; Escape
 * closes it and returns focus to the button, and choosing a link closes it, at
 * once: a panel still sliding shut would move the page under the scroll to
 * where the link goes.
 */
function SiteHeader({ waitlist }: { waitlist: boolean }) {
  const language = useSiteLanguage();
  const { header: words, pages } = FRAME_WORDS[language];
  const row = ROW[language];
  const [open, setOpen] = useState(false);
  // Closed by a link: no closing motion.
  const [chosen, setChosen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    setChosen(true);
  };
  const waitlistLink = useWaitlistLink(waitlistPath(language));
  const toggle = () => {
    setOpen((v) => !v);
    setChosen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const rowLink = `${ROW_LINK} ${row.link}`;
  const current = (isActive: boolean) => (isActive ? "bg-primary/6 text-primary-ink" : "");

  return (
    <header className={HEADER}>
      <div className={`${CONTAINER} flex h-16 items-center gap-2 max-[380px]:gap-0.5 max-[380px]:px-2`}>
        <HomeLink />
        <nav aria-label={words.navLabel} className={`hidden items-center ${row.nav} ${row.text}`}>
          {HEADER_PAGES.map((page) => (
            <NavLink
              key={page.id}
              to={pagePath(page.id, language)}
              className={({ isActive }) => `${rowLink} ${current(isActive)}`}
            >
              {pages[page.id]}
            </NavLink>
          ))}
          <Link to={MARKETING_LINKS.signIn} className={rowLink}>
            {words.signIn}
          </Link>
        </nav>
        {waitlist && (
          <a href={MARKETING_LINKS.demo} className={`hidden ${rowLink} ${row.demo}`}>
            {words.demo}
          </a>
        )}
        {waitlist && (
          <Link
            {...waitlistLink}
            onClick={(event) => {
              close();
              waitlistLink.onClick?.(event);
            }}
            className="btn btn-primary btn-sm max-[380px]:max-w-30 max-[380px]:min-h-[2.6rem] max-[380px]:px-2 max-[380px]:text-[0.78rem] max-[380px]:leading-tight max-[380px]:whitespace-normal sm:btn-md"
          >
            {words.waitlist}
          </Link>
        )}
        <IconButton
          ref={buttonRef}
          label={words.menu}
          icon={open ? X : Menu}
          size="md"
          className={row.menu}
          expanded={open}
          controls={menuId}
          onPress={toggle}
        />
      </div>
      {/* Important: the Collapse rules are outside the utilities' layer. */}
      <Collapse
        open={open}
        id={menuId}
        className={chosen ? "transition-none!" : undefined}
        data-marketing-menu=""
      >
        <nav
          aria-label={words.navLabel}
          className={`border-t border-base-300 ${row.menu} ${BAND_PAGE} ${open ? "" : "opacity-0"} ${chosen ? "" : FADE}`}
        >
          <ul className={`${CONTAINER} flex flex-col py-2`}>
            {HEADER_PAGES.map((page) => (
              <li key={page.id}>
                <NavLink
                  to={pagePath(page.id, language)}
                  onClick={close}
                  className={({ isActive }) =>
                    `block rounded-2xl px-2 py-3 font-medium hover:bg-base-200 ${current(isActive)}`
                  }
                >
                  {pages[page.id]}
                </NavLink>
              </li>
            ))}
            <li>
              <Link
                to={MARKETING_LINKS.signIn}
                onClick={close}
                className="block rounded-2xl px-3 py-3 font-medium hover:bg-base-200"
              >
                {words.signIn}
              </Link>
            </li>
            {waitlist && (
              <li>
                <a
                  href={MARKETING_LINKS.demo}
                  onClick={close}
                  className="block rounded-2xl px-3 py-3 font-medium hover:bg-base-200"
                >
                  {words.demo}
                </a>
              </li>
            )}
          </ul>
        </nav>
      </Collapse>
    </header>
  );
}
