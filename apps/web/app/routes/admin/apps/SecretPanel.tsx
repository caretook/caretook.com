import { useState } from "react";
import { Button, Message, Notice } from "~/components/ui";

// An app's client id and secret, shown once after create or rotate: the
// secret is never returned again, so the panel says so and offers a copy.
// Where the clipboard fails (missing on an insecure page, or the write is
// refused), it says to copy the secret by hand; the secret stays shown.

export type AppSecret = { clientId: string; clientSecret: string };

export function SecretPanel({ secret }: { secret: AppSecret }) {
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);
  const copySecret = async () => {
    try {
      // `clipboard` is missing on an insecure page, whatever the types say.
      const clipboard = navigator.clipboard as Clipboard | undefined;
      if (!clipboard) throw new Error("no clipboard");
      await clipboard.writeText(secret.clientSecret);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };
  return (
    <Notice tone="warning" role="status" data-app-secret="">
      <div className="space-y-2">
        <p className="font-semibold">Copy the secret now. It won't show again.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
          <dt className="text-muted">Client id</dt>
          <dd className="font-mono break-all" data-client-id="">
            {secret.clientId}
          </dd>
          <dt className="text-muted">Client secret</dt>
          <dd className="font-mono break-all select-all" data-client-secret="">
            {secret.clientSecret}
          </dd>
        </dl>
        <Button size="sm" onClick={() => void copySecret()}>
          {copy === "copied" ? "Secret copied" : "Copy secret"}
        </Button>
        {copy === "failed" && (
          <Message tone="error">Couldn't copy here. Select the secret above and copy it by hand.</Message>
        )}
      </div>
    </Notice>
  );
}
