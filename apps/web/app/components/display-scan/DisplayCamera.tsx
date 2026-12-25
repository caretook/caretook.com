import type { DisplayKind } from "@caretook/data/domain";

import { labelWords, scan as scanText } from "@caretook/data/i18n";
import { vital } from "@caretook/data/labels/vitals";
import { Camera, Check } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { ScanDialog } from "~/components/scan/ScanDialog";
import { Button, ChipGroup, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { buzz, openPhoneSettings, takeStill } from "~/lib/native/textCapture";
import { VITAL_OF } from "~/lib/scan/displayCheck";
import { cutToOutline } from "~/lib/scan/displayPicture";
import { useCapture } from "~/lib/scan/useCapture";

/**
 * The outline's shape for each kind of device, in parts of the camera's picture: round the device's face, so
 * its screen comes to about half the picture. A thermometer's and a scale's are round the screen and a little
 * of the body, which passes out between the corners: a scale's screen is a small part of a large face, and
 * filling the outline with the whole scale would leave its digits small. With no kind known, a plain one.
 */
const SHAPES: Record<DisplayKind | "any", { width: number; height: number }> = {
  cuff: { width: 0.62, height: 0.9 },
  oximeter: { width: 0.8, height: 0.56 },
  thermometer: { width: 0.84, height: 0.38 },
  scale: { width: 0.8, height: 0.38 },
  any: { width: 0.62, height: 0.6 },
};
/**
 * One small outline for every device, the phone held back: the device's body is in view, by which the phone's
 * model names it, and the cut from the whole photo still holds the device large.
 */
const FAR = { width: 0.46, height: 0.42 };
/** How long "Got it" stands in the band after a photo, in milliseconds: long enough to read, gone before the next. */
const GOT_MS = 900;

const NARROW = "max-[22rem]:px-2.5";

const CORNERS = [
  "top-0 left-0 rounded-tl-2xl border-t-[3px] border-l-[3px]",
  "top-0 right-0 rounded-tr-2xl border-t-[3px] border-r-[3px]",
  "bottom-0 left-0 rounded-bl-2xl border-b-[3px] border-l-[3px]",
  "right-0 bottom-0 rounded-br-2xl border-r-[3px] border-b-[3px]",
];

/**
 * The camera for a device's screen: the live picture with four corners to fill with the device, one line that
 * says so, and Take a photo. The photo is taken here, from the live picture, and only the part the corners held
 * (with a little room) is handed on, so the device is large in it. With no kind from the place that opened it,
 * one tap on a chip says which reading it is and the corners take that device's shape; untapped, the reader is
 * left to tell. `missed`: the last photo wasn't read, said in the band, with one line on what reads better.
 *
 * Where the live camera stopped or gave no photo, Take a photo opens the phone's own camera and the photo is
 * handed on whole. Where the phone refuses the app its camera there is no photo to take, and it says so with the
 * way to the phone's settings. Nothing here is kept: the photo lives in memory with whoever is handed it.
 */
export function DisplayCamera({
  known,
  kinds,
  missed = false,
  far = false,
  strip,
  onPhoto,
  onTook,
  onDone,
  onCancel,
}: {
  /** The place says which device (the vitals form opened for one reading). */
  known?: DisplayKind;
  /** The kinds a person may pick from: those that can be scanned here. */
  kinds: readonly DisplayKind[];
  missed?: boolean;
  /**
   * The camera stays open for one device after another: one small outline whatever the device, no chips (the
   * phone's model names each from its photo), and "Got it" with a buzz as each photo is in hand.
   */
  far?: boolean;
  /** Under the picture: the photos taken so far, as whoever holds them draws them. */
  strip?: ReactNode;
  onPhoto: (picture: Blob, kind: DisplayKind | undefined) => void;
  /** How one photo went, for a measure: the still's pixels, and the milliseconds from the tap to the photo in hand. */
  onTook?: (took: { pixels: number; ms: number }) => void;
  /** With it, Done stands beside Take a photo: the person has taken all they mean to. */
  onDone?: () => void;
  onCancel: () => void;
}) {
  const t = useText(scanText);
  const words = useWords();
  const titleId = useId();
  const [picked, setPicked] = useState<DisplayKind>();
  const kind = known ?? (far ? undefined : (picked ?? (kinds.length === 1 ? kinds[0] : undefined)));
  /** A photo is just in hand: said in the band, briefly. */
  const [got, setGot] = useState(0);
  useEffect(() => {
    if (!got) return;
    const timer = setTimeout(() => setGot(0), GOT_MS);
    return () => clearTimeout(timer);
  }, [got]);
  const [taking, setTaking] = useState(false);
  /** The live camera gave no photo: said once, and the phone's own camera is the way on. */
  const [noPhoto, setNoPhoto] = useState(false);
  const { windowRef, state } = useCapture({ on: true, fast: true, onText: () => {} });
  const outline = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLInputElement>(null);
  const running = state === "running";
  const stopped = typeof state === "object";
  /** The phone keeps the camera from the app: its own camera screen would open on nothing. */
  const refused = stopped && (state.failed === "cameraDenied" || state.failed === "cameraRestricted");
  const shape = far && !known ? FAR : SHAPES[kind ?? "any"];
  const name = (one: DisplayKind) => labelWords({ vital }, VITAL_OF[one], words);

  const take = async () => {
    const view = windowRef.current?.getBoundingClientRect();
    const at = outline.current?.getBoundingClientRect();
    if (!running || noPhoto || !view || !at) return own.current?.click();
    setTaking(true);
    const tapped = performance.now();
    try {
      const still = await takeStill();
      if (!still) return setNoPhoto(true);
      const box = { x: at.x - view.x, y: at.y - view.y, width: at.width, height: at.height };
      const cut = await cutToOutline(still.picture, view, box);
      if (far) {
        setGot((now) => now + 1);
        void buzz();
      }
      onTook?.({ pixels: still.pixels, ms: Math.round(performance.now() - tapped) });
      onPhoto(cut, kind);
    } catch {
      setNoPhoto(true);
    } finally {
      setTaking(false);
    }
  };

  return (
    <ScanDialog titleId={titleId} behind ownFocus data-scan-screen="display" onCancel={onCancel}>
      <div className="flex h-full flex-col landscape:flex-row">
        <div
          ref={windowRef}
          className={`relative flex h-[clamp(12.5rem,100dvh-20rem-env(safe-area-inset-bottom),55dvh)] shrink-0 flex-col landscape:h-full landscape:w-1/2 ${running ? "" : "bg-neutral"}`}
        >
          <div className="relative min-h-0 grow overflow-hidden">
            {running && (
              <div
                ref={outline}
                aria-hidden="true"
                data-display-outline={kind ?? ""}
                // The picture outside the outline is dimmed, so white corners show on a pale device too; inside is clear.
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.33)] motion-safe:transition-[width,height] motion-safe:duration-200"
                style={{ width: `${shape.width * 100}%`, height: `${shape.height * 100}%` }}
              >
                {CORNERS.map((corner) => (
                  <span
                    key={corner}
                    className={`absolute size-8 border-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
                  />
                ))}
              </div>
            )}
          </div>
          {!stopped && (
            <p
              role="status"
              data-scan-band=""
              className={`bg-neutral/80 text-neutral-content flex w-full items-center gap-2 px-4 py-2 ${got || missed ? "text-base font-semibold" : "text-sm"}`}
            >
              {got > 0 && <Check aria-hidden="true" className="size-5 shrink-0" />}
              {got
                ? t("display.got")
                : missed
                  ? t("display.notRead")
                  : t(
                      far && !known
                        ? "display.far"
                        : kind === "scale"
                          ? "display.fillScreen"
                          : "display.fill",
                    )}
            </p>
          )}
        </div>
        <div className="bg-base-100 flex min-h-0 grow flex-col">
          <div className="min-h-0 grow space-y-2 overflow-y-auto px-4 pt-2">
            {/* What reads better, in plain words, first under the picture: only after a photo that wasn't read. */}
            {missed && <p data-display-better="">{t("display.better")}</p>}
            <h2 id={titleId} className="text-lg font-semibold">
              {known ? name(known) : !far && kinds.length > 1 ? t("display.which") : t("display.title")}
            </h2>
            {strip}
            {!known && !far && kinds.length > 1 && (
              <ChipGroup
                label={t("display.which")}
                actions={kinds.map((one) => ({
                  id: one,
                  label: name(one),
                  pressed: picked === one,
                  onPress: () => setPicked(one),
                }))}
              />
            )}
            {stopped && (
              <div className="space-y-2">
                <Message tone="error">
                  {t(
                    state.failed === "cameraDenied"
                      ? "display.denied"
                      : state.failed === "cameraRestricted"
                        ? "display.restricted"
                        : "display.stopped",
                  )}
                </Message>
                {state.failed === "cameraDenied" && (
                  <Button size="sm" onClick={() => void openPhoneSettings()}>
                    {t("settings")}
                  </Button>
                )}
              </div>
            )}
            {noPhoto && <p role="status">{t("display.noPhoto")}</p>}
          </div>
          <div className="flex items-center justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* The phone's own camera: the way on where the live one can't run. Its photo is handed on whole. */}
            <input
              ref={own}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              data-display-own=""
              onChange={(e) => {
                const one = e.target.files?.[0];
                e.target.value = "";
                if (one) onPhoto(one, kind);
              }}
            />
            {/* With Done there are three: on the narrowest phone each is a little less wide, so they share the row. */}
            <Button className={onDone ? NARROW : undefined} onClick={onCancel}>
              {t("cancel")}
            </Button>
            {onDone && (
              <Button className={NARROW} data-display-done="" onClick={onDone}>
                {t("display.check")}
              </Button>
            )}
            <Button
              variant="primary"
              className={onDone ? NARROW : undefined}
              icon={Camera}
              disabled={taking || refused || state === "starting"}
              onClick={() => void take()}
            >
              {t("photo")}
            </Button>
          </div>
        </div>
      </div>
    </ScanDialog>
  );
}
