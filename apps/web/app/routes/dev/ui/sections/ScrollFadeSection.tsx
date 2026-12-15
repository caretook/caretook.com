import { ScrollFade } from "~/components/ui";
import { Example } from "../Example";

const LINES = ["Temp 99.1", "BP 120/80", "Pulse 72", "n: slept well", "e: physio visit", "Pain 3"];

export function ScrollFadeSection() {
  return (
    <>
      {[LINES, LINES.slice(0, 2)].map((lines) => (
        <Example key={lines.length} label={lines === LINES ? "More below" : "All of it shows"}>
          <div className="rounded-box border-base-300 flex max-h-28 w-60 flex-col border">
            <ScrollFade className="space-y-1 p-3 text-sm">
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </ScrollFade>
          </div>
        </Example>
      ))}
    </>
  );
}
