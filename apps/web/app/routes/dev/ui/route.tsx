import { Gallery } from "@caretook/ui/gallery";
import { requireDevUi } from "~/.server/devUi";
import { APP_GALLERY } from "./registry";

// The dev UI gallery (web only, 404 in production): the kit's gallery, every
// primitive and its variants with fictional data in light or dark, then the
// app's own parts (`APP_GALLERY`).
export const meta = () => [{ title: "UI gallery · Caretook" }, { name: "robots", content: "noindex" }];

export const loader = () => {
  requireDevUi();
  return null;
};

export default function DevUi() {
  return <Gallery sections={APP_GALLERY} />;
}
