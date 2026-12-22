import { auth } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, StatusMessage } from "../AuthCard";

// `/native/return?code=`: the https way back of the app's passkey sign-in, web
// only (lib/native/passkeyHandback). Apple's sign-in window hands this address
// to the app without loading it, so whoever sees the page is in some other
// browser, where the sign-in can't finish. It says so, and leaves the code
// alone: never shown, kept, sent on or put in a link.

export const meta = () => [
  { title: textOf(auth)("nativePasskey.title") },
  { name: "robots", content: "noindex" },
];

export default function NativeReturn() {
  const t = useText(auth);
  return (
    <AuthCard title={t("nativePasskey.heading")}>
      <StatusMessage>{t("nativePasskey.goBack")}</StatusMessage>
    </AuthCard>
  );
}
