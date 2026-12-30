// Preloaded by serve.sh --built, web-built.sh and apps/web's `start` (node --import): the built server adds
// the host's headers (apps/web/vercel.json) to every response that lacks them,
// as the host does for files it serves itself: prerendered marketing pages,
// assets and public/. The app's own responses already carry the full set,
// so a header already set is kept. And as the host does, it names the client's
// address, without which production mode refuses every rate-limited call (`clientIpKey`):
// a browser check's device names its own in a cookie (scripts/browser-checks/fixtures.mjs).
import { readFileSync } from "node:fs";
import { Server, ServerResponse } from "node:http";

const config = JSON.parse(readFileSync(new URL("../../apps/web/vercel.json", import.meta.url), "utf8"));
// The unconditional block (the staging and demo hosts' X-Robots-Tag blocks have `has`).
const headers = config.headers.find((h) => h.source === "/(.*)" && !h.has)?.headers ?? [];

const writeHead = ServerResponse.prototype.writeHead;
ServerResponse.prototype.writeHead = function (...args) {
  for (const { key, value } of headers) if (!this.hasHeader(key)) this.setHeader(key, value);
  return writeHead.apply(this, args);
};

const DEVICE_IP = /(?:^|;\s*)check-client-ip=([\d.]+)/;
const emit = Server.prototype.emit;
Server.prototype.emit = function (event, request, ...rest) {
  if (event === "request" && !process.env.CLIENT_IP_HEADER)
    request.headers["x-forwarded-for"] ??=
      DEVICE_IP.exec(request.headers.cookie ?? "")?.[1] ?? request.socket.remoteAddress;
  return emit.call(this, event, request, ...rest);
};
