import type { Route } from "./+types/route";

import { isError, logError, registeredAppService } from "~/.server/data";

// An app's logo (web only): the stored image with its type, cached for a day.
// A 404 when the app has none, doesn't exist or is turned off; a failed read is logged and a 500.

const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
const failed = (error: unknown) => {
  logError("accounts: the app's logo read failed", error);
  return new Response("Server error", { status: 500, headers: { "cache-control": "no-store" } });
};

export const loader = async ({ params }: Route.LoaderArgs) => {
  const slug = params.slug ?? "";
  const app = await registeredAppService.publicBySlug(slug);
  if (isError(app)) return failed(app);
  if (!app?.enabled) return notFound();
  const logo = await registeredAppService.logoBySlug(slug);
  if (isError(logo)) return failed(logo);
  if (!logo) return notFound();
  return new Response(new Uint8Array(logo.bytes), {
    headers: {
      "content-type": logo.type,
      "content-length": String(logo.bytes.byteLength),
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
};
