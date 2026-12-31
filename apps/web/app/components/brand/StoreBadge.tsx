import type { Language } from "@caretook/data/language";
import type { StoreLink } from "~/lib/app-shell/storeLinks";

// Apple's and Google's own badges (`public/badges/`), unchanged, in the page's
// language. Each store sets its badge's least size and the clear space around
// it: a quarter of the badge's height. Google's file has that space inside it,
// so it is drawn that much larger and the two stand the same height.

/** Each store's own words for its badge. */
const WORDS: Record<Language, Record<StoreLink["store"], string>> = {
  en: { ios: "Download on the App Store", android: "Get it on Google Play" },
  es: { ios: "Descárgalo en el App Store", android: "Descargar en Google Play" },
};

const LOOK = {
  ios: { file: "app-store", type: "svg", lg: "m-3.5 h-14", md: "m-2.5 h-10" },
  android: {
    file: "google-play",
    type: "png",
    lg: "h-[5.25rem]",
    md: "h-[3.75rem]",
  },
} as const;

/**
 * A store's badge, linked to the app's page there. `size`: `lg` alone on a phone, `md` side by side.
 * The page gives its language: the site's follows its address, the app's the device.
 */
export function StoreBadge({
  link,
  size,
  language,
}: {
  link: StoreLink;
  size: "lg" | "md";
  language: Language;
}) {
  const look = LOOK[link.store];
  return (
    <a
      href={link.url}
      rel="noreferrer"
      data-store-badge={link.store}
      className="rounded-field inline-block shrink-0"
    >
      <img
        src={`/badges/${look.file}-${language}.${look.type}`}
        alt={WORDS[language][link.store]}
        className={`${look[size]} w-auto`}
      />
    </a>
  );
}
