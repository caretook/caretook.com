import type { LoadingMarkProps } from "@caretook/ui/plain";

import { LoadingMark as KitLoadingMark } from "@caretook/ui/plain";
import { DemoRibbon } from "./DemoRibbon";
import { LogoMark } from "./LogoMark";

export type { LoadingMarkProps } from "@caretook/ui/plain";

/**
 * The loading look shared by the app's start-up screen (`AppLoading`) and the
 * in-app page loader (`ui/PageLoading`, B-908): the mark over a spinner and
 * the message, a status named by the message, and, while the app starts
 * (B-957), a `<progress>` bar. Only the message is in the live region, so a
 * step change is announced and a percentage isn't. Plain classes on the theme
 * tokens, so it renders before any script runs (the kit's `LoadingMark`, with
 * the app's logo as its mark); its container's CSS
 * (`[data-app-loading]`, `[data-page-loading]` in app.css) fades it in and
 * drops the spinner and the bar under reduced motion. On the demo build the
 * mark wears the `DemoRibbon`.
 */
export function LoadingMark(props: Omit<LoadingMarkProps, "mark">) {
  const mark = <LogoMark className="size-16" />;
  return (
    <KitLoadingMark {...props} mark={import.meta.env.DEMO_BUILD ? <DemoRibbon>{mark}</DemoRibbon> : mark} />
  );
}
