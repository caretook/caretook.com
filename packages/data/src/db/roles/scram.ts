import { randomBytes } from "node:crypto";

/** A random URL-safe password (32 bytes). */
export const randomPassword = () => randomBytes(32).toString("base64url");
