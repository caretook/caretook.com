import { setup } from "@caretook/data/i18n";
import { staffPushKinds } from "@caretook/data/domain";
import { installSteps } from "~/components/install/installCopy";
import { Button, Loading, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { AdminCard } from "../AdminCard";
import { useDevicePush } from "./useDevicePush";

// /admin/notifications: staff turn notifications on or off for the device in
// hand, and send it a test. Only controls that can work here show.

/**
 * How an iPhone or iPad gets notifications: the home-screen app alone has
 * them. The steps are Safari's, so any other browser is sent there first.
 */
function InstallFirst({ outsideSafari = false }: { outsideSafari?: boolean }) {
  const t = useText(setup);
  return (
    <>
      {outsideSafari && <p data-open-safari="">First, open this page in Safari.</p>}
      <p>
        On an iPhone or iPad, notifications work only in Caretook opened from the home screen. Add it, open it
        there, and come back to this page.
      </p>
      <ol className="list-decimal space-y-1 ps-5" data-install-steps="">
        {installSteps("ios", t).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </>
  );
}

const allowSteps = (
  <>
    <p>Notifications from Caretook are blocked on this device. To allow them:</p>
    <ul className="list-disc space-y-1 ps-5">
      <li>In the home-screen app on an iPhone or iPad: Settings, Notifications, Caretook.</li>
      <li>In a browser: the site settings, beside the address.</li>
    </ul>
  </>
);

function DevicePush({ publicKey }: { publicKey: string }) {
  const push = useDevicePush(publicKey);
  const { state, doing, busy, said } = push;
  const switchable = state === "on" || state === "off";
  return (
    <div className="space-y-3" data-push-state={state}>
      {state === "checking" && <Loading label="Checking this device…" />}
      {state === "install" && <InstallFirst />}
      {state === "openSafari" && <InstallFirst outsideSafari />}
      {state === "unsupported" && (
        <p>This browser can&apos;t show notifications. Try an up-to-date Chrome, Edge, Firefox or Safari.</p>
      )}
      {state === "blocked" && allowSteps}
      <Message>
        {switchable ? `Notifications are ${state === "on" ? "on" : "off"} for this device.` : ""}
      </Message>
      {switchable && (
        <div className="flex flex-wrap gap-2">
          {state === "on" && (
            <Button
              variant="primary"
              busy={busy}
              busyLabel={doing === "test" ? "Sending…" : undefined}
              onClick={push.test}
            >
              Send a test
            </Button>
          )}
          {/* One button that changes its words, so focus stays on it. */}
          <Button
            variant={state === "on" ? "secondary" : "primary"}
            busy={busy}
            busyLabel={doing === "on" ? "Turning on…" : doing === "off" ? "Turning off…" : undefined}
            onClick={state === "on" ? push.turnOff : push.turnOn}
          >
            {state === "on" ? "Turn off" : "Turn on"}
          </Button>
        </div>
      )}
      <Message tone={said?.tone} data-push-said="">
        {said?.text}
      </Message>
      {(state === "blocked" || state === "unknown") && <Button onClick={push.look}>Check again</Button>}
    </div>
  );
}

export function NotificationsPage({ publicKey }: { publicKey: string | null }) {
  const invites = staffPushKinds(import.meta.env.APP_ENV).includes("inviteRequest");
  return (
    <AdminCard id="notifications" level={1} title="Notifications">
      <p className="text-muted text-sm">
        Hear about a new problem report{invites && " or invite request"} on the device you&apos;re holding. A
        notification says only that one came, never who sent it or what they wrote.
      </p>
      {publicKey ? (
        <DevicePush publicKey={publicKey} />
      ) : (
        <p data-push-state="notSetUp">
          Notifications aren&apos;t set up here: this site has no push keys yet.
        </p>
      )}
    </AdminCard>
  );
}
