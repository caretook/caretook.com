import { Play, Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "~/components/ui/plain";
import type { JotFilmContent } from "../sections/types";
import { useSiteLanguage } from "../site/language";
import { pagePath } from "../site/pages";
import { HOME_FILM } from "../site/screenshotManifest";
import still from "./jot-film.jpg";
import { ShareLink } from "./ShareLink";

const FRAME = "h-auto w-full rounded-4xl border border-(--line)";

/** A refusal, a stop or no network or codec leaves the browser's own controls, which say so; anything else is a fault. */
const EXPECTED = ["NotAllowedError", "AbortError", "NotSupportedError"];
const notPlayed = (error: unknown) => {
  if (!(error instanceof DOMException && EXPECTED.includes(error.name)))
    console.error("Home's film didn't play", error);
};

/**
 * Home's film on Jot, in a 4:5 place that never changes size. Nothing of it loads until it is asked
 * for, and it never plays by itself. Before that it is its still with our own Play under the jot
 * circle drawn on it: phones lay their own play button over the middle, on that circle. From the first play
 * the browser's own controls take over. The still alone until the film is uploaded.
 *
 * Under it, Share hands out the address of the video's own page (`/video`), from Home too.
 *
 * It starts muted. Our sound button comes under it with the first play, clear of the controls along its
 * bottom and the captions along its top, and follows the browser's own volume control.
 *
 * The film has music and no speech, so its captions say only that; what it shows is told in words
 * under it, for people who can't see it. Those words are out of sight (never out of the accessibility
 * tree) until the keyboard reaches them, and stay in sight while they are open.
 */
export function JotFilm({ content, film = HOME_FILM }: { content: JotFilmContent; film?: typeof HOME_FILM }) {
  const language = useSiteLanguage();
  const video = useRef<HTMLVideoElement>(null);
  const [asked, setAsked] = useState(false);
  const [silent, setSilent] = useState(true);
  if (!film)
    return (
      <img src={still} alt={content.stillAlt} width={1080} height={1350} loading="lazy" className={FRAME} />
    );
  return (
    <div className="relative">
      <div className="relative">
        <video
          ref={video}
          aria-label={content.label}
          poster={still}
          width={1080}
          height={1350}
          preload="none"
          playsInline
          controls={asked}
          onVolumeChange={({ currentTarget: { muted, volume } }) => setSilent(muted || volume === 0)}
          className={`block aspect-4/5 bg-(--wash) ${FRAME}`}
        >
          <source src={film[720]} type="video/mp4" media="(max-width: 640px)" />
          <source src={film[1080]} type="video/mp4" />
          <track
            kind="captions"
            src={`/film/jot-film.${language}.vtt`}
            srcLang={language}
            label={content.captions}
          />
        </video>
        {asked ? null : (
          <div className="absolute inset-0 overflow-hidden rounded-4xl">
            {/* Under the still's jot circle, which ends at 62% of its height. The whole still starts the film:
                the button's `::after` reaches past every edge and is cut off here. Not `inset-0` from this box:
                the button's lift and press are transforms, which would shrink it to the button mid-tap. */}
            <Button
              variant="outlined"
              size="lg"
              icon={Play}
              className="absolute inset-x-0 top-[66%] mx-auto w-fit after:absolute after:-inset-160"
              onClick={() => {
                // Now, not at the next render: only a player with controls takes the focus.
                flushSync(() => setAsked(true));
                if (video.current) video.current.muted = true;
                void video.current?.play().catch(notPlayed);
                // The button goes with its press: the player takes the keyboard's place.
                video.current?.focus();
              }}
            >
              {content.play}
            </Button>
          </div>
        )}
      </div>
      {/* Sound at the left edge, Share at the right: Share is there from the start, so nothing moves on Play. */}
      <div className="mt-2 flex min-h-12 flex-wrap justify-end gap-x-2">
        {asked ? (
          <Button
            variant="ghost"
            className="me-auto px-3"
            icon={silent ? VolumeX : Volume2}
            onClick={() => {
              const player = video.current;
              if (!player) return;
              // Its slider at nothing is silent too, muted or not.
              if (silent && player.volume === 0) player.volume = 1;
              player.muted = !silent;
            }}
          >
            {silent ? content.sound.on : content.sound.off}
          </Button>
        ) : null}
        <ShareLink words={content.share} title={content.label} path={pagePath("video", language)} />
      </div>
      <details className="sr-only open:not-sr-only open:mt-2 focus-within:not-sr-only focus-within:mt-2">
        <summary className="min-h-12 cursor-pointer py-3 text-base font-semibold text-primary-ink hover:underline">
          {content.story.heading}
        </summary>
        <div className="space-y-3 pb-2 leading-[1.6]">
          {content.story.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </details>
    </div>
  );
}
