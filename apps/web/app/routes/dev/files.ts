import type { Route } from "./+types/files";

import { MAX_SEALED_BYTES } from "@caretook/data/domain";

import { asLocalFileStore, fileStore, readLocal, verifyLocalToken, writeLocal } from "~/.server/data";
import { devUiEnabled } from "~/.server/devUi";

// The local file store's links (404 in production or without the local
// stand-in): PUT stores the bytes and GET serves them, each after its signed
// token checks out (403 when bad or expired).
// Every PUT link is a sealed document file or its preview, each allowed up to MAX_SEALED_BYTES.
const MAX_BYTES = MAX_SEALED_BYTES;

const handle = async (request: Request, key: string) => {
  const store = devUiEnabled() ? asLocalFileStore(fileStore()) : null;
  if (!store) return new Response("Not found", { status: 404 });
  const token = new URL(request.url).searchParams.get("t");
  if (!verifyLocalToken(token, key, request.method)) return new Response("Forbidden", { status: 403 });
  const headers = { "cache-control": "no-store" };
  if (request.method === "PUT") {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES) return new Response("Too large", { status: 413, headers });
    await writeLocal(store.dir, key, bytes);
    return new Response(null, { status: 200, headers });
  }
  const bytes = await readLocal(store.dir, key);
  if (!bytes) return new Response("Not found", { status: 404, headers });
  return new Response(bytes, { headers: { ...headers, "content-type": "application/octet-stream" } });
};

export const loader = ({ request, params }: Route.LoaderArgs) => handle(request, params.key);
export const action = ({ request, params }: Route.ActionArgs) => handle(request, params.key);
