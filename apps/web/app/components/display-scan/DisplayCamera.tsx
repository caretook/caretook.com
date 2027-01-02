import { scan as scanText } from "@caretook/data/i18n";
import type { DisplayKind } from "@caretook/data/domain";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { BAND_LINE, ScanDialog } from "~/components/scan/ScanDialog";
import { ScanFoot } from "~/components/scan/ScanFoot";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { isNativeApp } from "~/lib/native/platform";
import { MarksOver } from "~/lib/native/systemBars";
import { buzz, openPhoneSettings, takeStill } from "~/lib/native/textCapture";
import type { Box } from "~/lib/scan/displayPicture";
import { cutToOutline } from "~/lib/scan/displayPicture";
import type { ScanHold } from "~/lib/scan/scanRow";
import { scanRow } from "~/lib/scan/scanRow";
import { useCapture } from "~/lib/scan/useCapture";
import { ScanExamples } from "./ScanExamples";

/**
 * One small outline for every device, whatever opened the camera, to fill with the device's SCREEN: measured on
 * the user's photos, a screen that fills most of the cut is read right, and one that is a third of it is left
 * empty however many pixels it has. No outline by kind: a person snaps a cuff, an oximeter and a thermometer one
 * after another without saying which. One shape on every phone, sized from the picture's width alone: a share
 * of its height would flatten the outline, and the cut with it, on a short phone.
 */
const FAR = { width: 0.46, tall: 0.9 };
/** How long "Got it" stands in the band after a photo, in milliseconds: long enough to read, gone before the next. */
const GOT_MS = 900;

const CORNERS = [
  "top-0 left-0 rounded-tl-2xl border-t-[3px] border-l-[3px]",
  "top-0 right-0 rounded-tr-2xl border-t-[3px] border-r-[3px]",
  "bottom-0 left-0 rounded-bl-2xl border-b-[3px] border-l-[3px]",
  "right-0 bottom-0 rounded-br-2xl border-r-[3px] border-b-[3px]",
];

/**
 * The camera for a device's screen, open for one device after another: the live picture with four corners to
 * hold the device in, one line that says so, and the scanners' one row of buttons (`scanRow`). The photo is taken here, from the live picture,
 * and only the part the corners held (with a little room) is handed on, so the device is large in it; "Got it"
 * with a buzz says it is in hand. Until the first photo of an opening, a drawing of each of `examples` shows in
 * the outline in turn, once: a device with its screen filling it. Which device it is, the reader tells: nothing here asks. `missed`: the last
 * photo wasn't read, said in the band, with one line on what reads better.
 *
 * Where the live camera stopped, gave no photo or gives none on this phone (an older app), Take Photo opens the
 * phone's own camera and the photo is handed on whole. Where no camera can run at all (the web) there is no
 * picture and no fault is said: the same button adds a photo. Where the phone refuses the app its camera there is no photo to take, and it says so with the
 * way to the phone's settings. Nothing here is kept: the photo lives in memory with whoever is handed it.
 */
export function DisplayCamera({
  missed = false,
  examples,
  strip,
  onPhoto,
  onTook,
  onStill,
  onDone,
  onCancel,
}: {
  missed?: boolean;
  /** The devices this phone reads: each is drawn in the outline once, before the first photo. */
  examples?: readonly DisplayKind[];
  /** Under the picture: the photos taken so far, as whoever holds them draws them. */
  strip?: ReactNode;
  onPhoto: (picture: Blob) => void;
  /** How one photo went, for a measure: the still's pixels, and the milliseconds from the tap to the photo in hand. */
  onTook?: (took: { pixels: number; ms: number }) => void;
  /**
   * For a measure: the whole still just before its cut is handed on, with the live view's window and the
   * outline's place in it, so another cut of the same still can be made.
   */
  onStill?: (still: { picture: Blob; view: { width: number; height: number }; outline: Box }) => void;
  /** With it, something taken waits: the row has Done, the person has taken all they mean to (`scanRow`). */
  onDone?: () => void;
  onCancel: () => void;
}) {
  const t = useText(scanText);
  const titleId = useId();
  /** A photo is just in hand: said in the band, briefly. */
  const [got, setGot] = useState(0);
  useEffect(() => {
    if (!got) return;
    const timer = setTimeout(() => setGot(0), GOT_MS);
    return () => clearTimeout(timer);
  }, [got]);
  const [taking, setTaking] = useState(false);
  /** A photo was taken since the camera opened: the example drawings are gone, so none lies over the next device. */
  const [taken, setTaken] = useState(false);
  /** A photo was just taken: the row is Done's until "Done, scan another". */
  const [hold, setHold] = useState<ScanHold>(null);
  /** The live camera gave no photo: said once, and the phone's own camera is the way on. */
  const [noPhoto, setNoPhoto] = useState(false);
  /** The last tap's still failed: said until one comes. */
  const [failed, setFailed] = useState(false);
  /** Rises to ask for a camera that stopped again. */
  const [again, setAgain] = useState(0);
  /** Rises as a camera goes: a still asked of it that never comes is waited for no longer. */
  const camera = useRef(0);
  const native = isNativeApp();
  const { windowRef, state } = useCapture({
    on: native,
    again,
    fast: true,
    onText: () => {},
    onEnded: () => {
      camera.current++;
      setTaking(false);
    },
  });
  const outline = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLInputElement>(null);
  /** Cancel closed the camera: a still that comes after is no one's, and is dropped. Done waits for it instead. */
  const closed = useRef(false);
  // Nor is one handed on once the camera is gone some other way (the page was left).
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  const cancel = () => {
    closed.current = true;
    onCancel();
  };
  const running = state === "running";
  /** No live camera here, now or later: nothing stopped, and the photo comes another way. */
  const none = !native || (typeof state === "object" && state.failed === "unsupported");
  const stopped = !none && typeof state === "object";
  /** The phone keeps the camera from the app: its own camera screen would open on nothing. */
  const refused = stopped && (state.failed === "cameraDenied" || state.failed === "cameraRestricted");

  const row = scanRow(
    { another: true, photosOnly: true, noPhoto: refused, kept: !!onDone, running, stopped, working: taking },
    hold,
  );
  if (row.hold !== hold) setHold(row.hold);

  /** This phone's running camera gives no still at all: each tap opens the phone's own. */
  const noStill = useRef(false);
  const take = async () => {
    const view = windowRef.current?.getBoundingClientRect();
    const at = outline.current?.getBoundingClientRect();
    if (!running || noStill.current || noPhoto || !view || !at) return own.current?.click();
    setTaking(true);
    setTaken(true);
    const tapped = performance.now();
    const mine = camera.current;
    try {
      const still = await takeStill();
      if (closed.current) return;
      // The camera went before it gave one (the phone locked): no fault of the next camera's.
      if ((!still || typeof still === "string") && mine !== camera.current) return;
      // A still that failed: the live view stays and says to try again. No still on this phone at all: its own
      // camera, now and at the next taps.
      if (still === "again" || still === "unsettled") return setFailed(true);
      if (!still) {
        noStill.current = true;
        return own.current?.click();
      }
      setFailed(false);
      const box = { x: at.x - view.x, y: at.y - view.y, width: at.width, height: at.height };
      const cut = await cutToOutline(still.picture, view, box);
      if (closed.current) return;
      setGot((now) => now + 1);
      void buzz();
      onTook?.({ pixels: still.pixels, ms: Math.round(performance.now() - tapped) });
      onStill?.({ picture: still.picture, view: { width: view.width, height: view.height }, outline: box });
      setHold("photo");
      onPhoto(cut);
    } catch {
      if (mine === camera.current) setNoPhoto(true);
    } finally {
      if (mine === camera.current) setTaking(false);
    }
  };

  return (
    <ScanDialog
      titleId={titleId}
      behind={!none}
      modal={none}
      ownFocus
      data-scan-screen="display"
      onCancel={cancel}
    >
      <div className="flex h-full flex-col landscape:flex-row">
        {!none && (
          <div
            ref={windowRef}
            className={`relative flex h-[clamp(12.5rem,100dvh-20rem-env(safe-area-inset-bottom),55dvh)] shrink-0 flex-col landscape:h-full landscape:w-1/2 ${running ? "" : "bg-neutral"}`}
          >
            <MarksOver ground={running ? "dark" : "neutral"} />
            <div className="relative min-h-0 grow overflow-hidden">
              {running && (
                <div
                  ref={outline}
                  aria-hidden="true"
                  data-display-outline=""
                  // The picture outside the outline is dimmed, so white corners show on a pale device too; inside is clear.
                  className="@container-[size] absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.33)]"
                  style={{ width: `${FAR.width * 100}%`, aspectRatio: `1 / ${FAR.tall}` }}
                >
                  {CORNERS.map((corner) => (
                    <span
                      key={corner}
                      className={`absolute size-8 border-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
                    />
                  ))}
                  {examples && !taken && <ScanExamples kinds={examples} />}
                </div>
              )}
            </div>
            {!stopped && (
              <p
                role="status"
                data-scan-band=""
                className={`bg-neutral/80 text-neutral-content flex w-full items-center gap-2 px-4 py-2 font-semibold ${BAND_LINE}`}
              >
                {got > 0 && <Check aria-hidden="true" className="size-5 shrink-0" />}
                {got ? t("display.got") : missed ? t("display.notRead") : t("display.far")}
              </p>
            )}
          </div>
        )}
        <div className="bg-base-100 flex min-h-0 grow flex-col">
          <div className="min-h-0 grow space-y-2 overflow-y-auto px-4 pt-2">
            {/* What reads better, in plain words, first under the picture: only after a photo that wasn't read. */}
            {missed && <p data-display-better="">{t("display.better")}</p>}
            <h2 id={titleId} className="text-lg font-semibold">
              {t("display.title")}
            </h2>
            {none && <p>{t("display.add")}</p>}
            {/* The way on to the check waits for a photo on its way: leaving stops the camera, and it would be lost. */}
            {strip && <div inert={taking}>{strip}</div>}
            {stopped && (
              <div className="space-y-2">
                <Message tone="error">
                  {t(
                    state.failed === "cameraDenied"
                      ? "display.denied"
                      : state.failed === "cameraRestricted"
                        ? "display.restricted"
                        : row.ways.includes("photo")
                          ? "display.stopped"
                          : "display.stoppedKept",
                  )}
                </Message>
                {state.failed === "cameraDenied" && (
                  <Button className="min-h-11" onClick={() => void openPhoneSettings()}>
                    {t("settings")}
                  </Button>
                )}
                {!refused && (
                  <Button
                    className="min-h-11"
                    data-display-again=""
                    onClick={() => {
                      setHold(null);
                      setAgain((n) => n + 1);
                    }}
                  >
                    {t("camera")}
                  </Button>
                )}
              </div>
            )}
            {(noPhoto || failed) && <p role="status">{t("display.noPhoto")}</p>}
          </div>
          <div className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* The phone's own camera: the way on where the live one can't run. Its photo is handed on whole. */}
            <input
              ref={own}
              type="file"
              accept="image/*"
              // A browser offers the photos the person has too.
              capture={native ? "environment" : undefined}
              hidden
              data-display-own=""
              onChange={(e) => {
                const one = e.target.files?.[0];
                e.target.value = "";
                if (!one) return;
                setTaken(true);
                setHold("photo");
                onPhoto(one);
              }}
            />
            <ScanFoot
              ways={native ? row.ways : row.ways.map((way) => (way === "photo" ? "pick" : way))}
              working={row.working}
              says={t("display.taking")}
              waits={state === "starting" && !row.inHand}
              onWay={{
                cancel,
                done: onDone,
                another: () => setHold(null),
                photo: () => void take(),
                pick: () => void take(),
              }}
            />
          </div>
        </div>
      </div>
    </ScanDialog>
  );
}
