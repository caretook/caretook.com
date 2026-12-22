import { createCaretookAuthClient } from "@caretook/auth/client";
import { isNativeApp } from "../native/platform";
import { tokenStore } from "../native/tokenStore";

// Same-origin cookies on the web; the native app points at the deployed web
// server and signs in with a bearer token kept in secure storage (lib/native).
export const authClient = createCaretookAuthClient(
  import.meta.env.VITE_API_ORIGIN || undefined,
  isNativeApp() ? tokenStore : undefined,
);
