// The store app's first start: the phone is asked for the person's age group before the router, so before a link's
// page, sign-in, sync or anything sent to us. entry.client.tsx loads this in the native build only, and starts the
// app once it resolves. How it works: docs/domain/age-group.md.

import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { AppKit } from "~/components/ui/AppKit";
import { deviceText } from "~/lib/i18n/text";
import { ageMark, keepAgeMark, markAfter } from "~/lib/native/ageMark";
import { askAge, canAskAge } from "~/lib/native/ageSignal";
import { AgeGate } from "./AgeGate";

/**
 * Resolves when the app may open: at once where it was settled before or the phone can't be asked, else once the
 * person is through the page. Under 13 it doesn't, and the page stays. Rejects when the page couldn't be drawn.
 */
export async function openAgeGate(reload = () => window.location.reload()): Promise<void> {
  let mark = ageMark();
  if (mark === "open" || (mark !== "stopped" && !(await canAskAge()))) return;

  // The page as it was sent has to stay as it is: hydration takes it over afterwards. So this is drawn beside it.
  const under = [...document.body.children].filter((element) => !element.hasAttribute("inert"));
  // Made in a document of its own, and moved to the page once it has its root: a root marks the document its element
  // is in as listened to, and the app, hydrated on this one, would then attach none of its own listeners.
  const place = document.implementation.createHTMLDocument("").createElement("div");
  for (const element of under) element.setAttribute("inert", "");

  let failed: (error: unknown) => void = () => {};
  let passed = () => {};
  const over = new Promise<void>((resolve, reject) => {
    passed = resolve;
    failed = reject;
  });
  const root = createRoot(place, { onUncaughtError: (error) => failed(error) });
  document.body.append(place);

  let left = false;
  let asks = 0;
  const leave = () => {
    left = true;
    passed();
  };
  const ask = async () => {
    const mine = ++asks;
    const answer = await askAge();
    // Asked again since: only the newest answer counts.
    if (mine !== asks) return;
    mark = markAfter(mark, answer);
    keepAgeMark(mark);
    if (mark !== "stopped") return leave();
    // After Not now the app is open already: a new start shows the page that stops it.
    if (left) reload();
    else draw();
  };
  const draw = () =>
    root.render(
      <I18nextProvider i18n={deviceText}>
        <AppKit>
          <AgeGate stopped={mark === "stopped"} ask={ask} onNotNow={leave} />
        </AppKit>
      </I18nextProvider>,
    );

  try {
    draw();
    await over;
  } finally {
    root.unmount();
    place.remove();
    for (const element of under) element.removeAttribute("inert");
  }
}
