import { useState } from "react";
import { Button, Notice } from "~/components/ui";

// An app's client id and secret, shown once after create or rotate: the
// secret is never returned again, so the panel says so and offers a copy.

export type AppSecret = { clientId: string; clientSecret: string };

export function SecretPanel({ secret }: { secret: AppSecret }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const clipboard = navigator.clipboard as Clipboard | undefined;
    void clipboard?.writeText(secret.clientSecret).then(() => setCopied(true));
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
          <dd className="font-mono break-all" data-client-secret="">
            {secret.clientSecret}
          </dd>
        </dl>
        <Button size="sm" onClick={copy}>
          {copied ? "Secret copied" : "Copy secret"}
        </Button>
      </div>
    </Notice>
  );
}
