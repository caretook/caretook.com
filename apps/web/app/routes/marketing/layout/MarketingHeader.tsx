import { Menu, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink } from "react-router";

import { FullLogo } from "~/components/brand";
import { Collapse, IconButton } from "~/components/ui/plain";
import { BAND_PAGE, CONTAINER, HEADER_SURFACE } from "../sections/look";
import { useSiteLanguage } from "../site/language";
import { MARKETING_LINKS, MARKETING_PAGES, pagePath, waitlistPath } from "../site/pages";
import { FRAME_WORDS } from "./frameWords";
import { LanguageSwitch, useOtherAddress } from "./LanguageSwitch";

const HEADER_PAGES = MARKETING_PAGES.filter((p) => "header" in p && p.header);

/** The menu panel's fade, beside `Collapse`'s slide. */
const FADE =
  "motion-safe:transition-opacity motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease)";

/**
 * The marketing header: the wordmark, the header pages, Sign in, the page in
 * the other language (when it has one) and Join the waitlist, in the page's
 * language; a page not written in it is linked at its English address. Below `md` the pages and Sign in move into a disclosure menu: a
 * button with `aria-expanded` that slides and fades open a panel under the
 * header (`Collapse`; at once under "reduce motion"). It traps nothing; Escape
 * closes it and returns focus to the button, and choosing a link closes it, at
 * once: a panel still sliding shut would move the page under the scroll to
 * where the link goes.
 */
export function MarketingHeader() {
  const language = useSiteLanguage();
  const { header: words, pages } = FRAME_WORDS[language];
  const other = useOtherAddress();
  const [open, setOpen] = useState(false);
  // Closed by a link: no closing motion.
  const [chosen, setChosen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    setChosen(true);
  };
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

  const navLink = ({ isActive }: { isActive: boolean }) =>
    `rounded-field px-3 py-2 font-medium hover:bg-base-200 ${isActive ? "text-primary-ink" : ""}`;

  return (
    <header className={`sticky top-0 z-30 ${HEADER_SURFACE}`}>
      <div className={`${CONTAINER} flex h-16 items-center gap-2`}>
        <Link to={pagePath("home", language)} className="mr-auto rounded-field" aria-label={words.homeLabel}>
          <FullLogo />
        </Link>
        <nav aria-label={words.navLabel} className="hidden items-center gap-1 md:flex">
          {HEADER_PAGES.map((page) => (
            <NavLink key={page.id} to={pagePath(page.id, language)} className={navLink}>
              {pages[page.id]}
            </NavLink>
          ))}
          <Link to={MARKETING_LINKS.signIn} className="rounded-field px-3 py-2 font-medium hover:bg-base-200">
            {words.signIn}
          </Link>
          {other && (
            <LanguageSwitch to={other} className="rounded-field px-3 py-2 font-medium hover:bg-base-200" />
          )}
        </nav>
        <Link to={waitlistPath(language)} onClick={close} className="btn btn-primary btn-sm sm:btn-md">
          {words.waitlist}
        </Link>
        <IconButton
          ref={buttonRef}
          label={words.menu}
          icon={open ? X : Menu}
          size="md"
          className="md:hidden"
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
          className={`border-t border-base-300 md:hidden ${BAND_PAGE} ${open ? "" : "opacity-0"} ${chosen ? "" : FADE}`}
        >
          <ul className={`${CONTAINER} flex flex-col py-2`}>
            {HEADER_PAGES.map((page) => (
              <li key={page.id}>
                <NavLink
                  to={pagePath(page.id, language)}
                  onClick={close}
                  className={({ isActive }) => `block py-3 ${navLink({ isActive })}`}
                >
                  {pages[page.id]}
                </NavLink>
              </li>
            ))}
            <li>
              <Link
                to={MARKETING_LINKS.signIn}
                onClick={close}
                className="block rounded-field px-3 py-3 font-medium hover:bg-base-200"
              >
                {words.signIn}
              </Link>
            </li>
            {other && (
              <li>
                <LanguageSwitch
                  to={other}
                  onChoose={close}
                  className="block rounded-field px-3 py-3 font-medium hover:bg-base-200"
                />
              </li>
            )}
          </ul>
        </nav>
      </Collapse>
    </header>
  );
}
