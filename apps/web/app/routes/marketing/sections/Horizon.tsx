import about from "./story/about.svg?no-inline";
import faq from "./story/faq.svg?no-inline";
import features from "./story/features.svg?no-inline";
import support from "./story/support.svg?no-inline";

/**
 * The night shift: the main pages tell one evening outside the house, in the header's order. Home is
 * the house alone, its light on; on Features a visitor comes up the hill with a lantern; on About the
 * dog runs to meet them; on the FAQ the lantern changes hands; on Support the caregiver heads out with
 * the dog. Every other page has the house alone, the standard horizon.
 */
const SCENES = { features, about, faq, support };

/**
 * The Blue Ridge from the founders’ story, the house on it with its windows lit: app.css's `horizon`,
 * the drawing the start-up screen and the share card have too, with a page's `scene` over it: the
 * figures alone, on the same 1440 × 176 canvas, the same light and dark. Every page shows the whole of
 * it, never cut off or faded (the user's word); a phone may zoom in, on the house's end, where the
 * figures are. In flow so even a long translation or a wrapped button clears the skyline.
 */
export function Horizon({ scene }: { scene?: keyof typeof SCENES }) {
  return (
    <div
      aria-hidden="true"
      className="horizon pointer-events-none relative h-[23.8vw] overflow-hidden max-sm:bg-size-[195%_auto] sm:h-[12.2vw] print:hidden"
    >
      {scene && (
        <>
          {/* Dark only: the mist, laid out as the horizon under it. */}
          <div className="horizon absolute inset-0 [--horizon:var(--horizon-mist)] max-sm:bg-size-[195%_auto]" />
          <img
            src={SCENES[scene]}
            alt=""
            width={1440}
            height={176}
            className="absolute right-0 bottom-0 h-auto w-full max-w-none max-sm:w-[195%]"
          />
        </>
      )}
    </div>
  );
}
