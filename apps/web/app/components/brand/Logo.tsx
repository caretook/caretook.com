import type { LogoProps } from "@caretook/ui/plain";

import { Logo, LOGO_NAME, LOGO_SIZES, LOGO_TAGLINE } from "@caretook/ui/plain";
import { DEMO_WORD, DemoRibbon } from "./DemoRibbon";
import { LogoMark } from "./LogoMark";
import { BRAND } from "./name";

/**
 * The header logo mirrored, for the demo's link back to the real site: `lead`
 * in the tagline's look above the name, then the plain mark, never with the
 * `DemoRibbon`. The text reads as one phrase ("Go back to Caretook"). `footer` is the demo footer's smaller size.
 */
export function BackLogo({ lead, size = "header" }: { lead: string; size?: "header" | "footer" }) {
  const s = LOGO_SIZES[size];
  return (
    <span className={`flex items-center ${s.gap}`}>
      {/* Tuned by eye: the short letters ("aretoo") as far below the line above as the logo's ("are, taken"). */}
      <span className="flex flex-col items-end pt-px whitespace-nowrap">
        <span className={`${s.tagline} -mb-0.75 ${LOGO_TAGLINE}`}>{lead}</span>{" "}
        <span className={`${s.name} ${LOGO_NAME}`}>{BRAND.name}</span>
      </span>
      <LogoMark className={`${s.mark} shrink-0`} />
    </span>
  );
}

/**
 * The full logo (the kit's `Logo`): the mark, "Caretook" in bold, and the tagline tucked just
 * under it. `header` fits the 64px bars, `footer` the demo footer;
 * `hero` is home's h1 (the caller wraps it; the mark is hidden, so the
 * heading's name is "Caretook Care, taken."). In `header` and `footer` the tagline is
 * hidden from screen readers, so the link around it is named "Caretook". With `wordHiddenBelow`, the
 * words are screen-reader text below that breakpoint (the mark stays), so a
 * link around it keeps its name on narrow screens. On the demo build the mark
 * wears the `DemoRibbon` and the logo's text ends in "Demo".
 */
export function FullLogo(props: Pick<LogoProps, "size" | "wordHiddenBelow">) {
  const logo = (
    <Logo
      {...BRAND}
      {...props}
      mark={
        import.meta.env.DEMO_BUILD
          ? ({ className }) => (
              <DemoRibbon words={props.wordHiddenBelow ?? "always"}>
                <LogoMark className={className} />
              </DemoRibbon>
            )
          : LogoMark
      }
    />
  );
  // `DEMO_BUILD` is a literal at build: no other build holds the ribbon or this wrapper.
  return import.meta.env.DEMO_BUILD ? (
    <span className="relative isolate block">
      {logo} <span className="sr-only">{DEMO_WORD}</span>
    </span>
  ) : (
    logo
  );
}
