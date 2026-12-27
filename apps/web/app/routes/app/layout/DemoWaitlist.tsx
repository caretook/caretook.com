import { common } from "@caretook/data/i18n";
import { Check, ListPlus } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import { Button, HIT_AREA, Message, useShowModal } from "~/components/ui";
import { rpc } from "~/lib/core/rpc";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { joinedInApp, keepJoinedInApp } from "~/lib/marketing/demoWaitlistRecord";
import { DEMO_WAITLIST_TEXT } from "./demoWaitlistText";
import { useDemoWaitlistNudge } from "./useDemoWaitlistNudge";

type State = "ask" | "sending" | "failed" | "joined";

/**
 * The demo app's header button, Ask to join (the frame renders it only
 * on the demo build). It opens a small dialog naming the visitor's own address
 * with one button to join (`demo.joinWaitlist`, which sends the session's
 * address, never one from here, and refuses a session that isn't this
 * account's). The dialog waits for the answer: it says so
 * plainly when it didn't work, and when it did; from then on the button says
 * "Asked to join", after a reload too (this device remembers it, per account),
 * and opens the dialog's "you're on it" again. After ten minutes of use a toast
 * offers the same dialog, once (`useDemoWaitlistNudge`).
 *
 * Below `lg` it's its icon alone (as the section links are), its name still
 * read out; from `lg`, the icon and the name.
 */
export function DemoWaitlist({ userId, email }: { userId: string; email: string }) {
  const language = useLanguage();
  const words = DEMO_WAITLIST_TEXT[language];
  const kit = useText(common);
  const [state, setState] = useState<State>(() => (joinedInApp(userId) ? "joined" : "ask"));
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const ownClose = useShowModal(ref, open);
  const titleId = useId();
  const joined = state === "joined";
  const sending = state === "sending";
  const openDialog = useCallback(() => {
    setState((now) => (now === "failed" ? "ask" : now));
    setOpen(true);
  }, []);
  const endNudge = useDemoWaitlistNudge({ userId, joined, language, onJoin: openDialog });

  const join = async () => {
    setState("sending");
    // Names the account shown: a session changed in another tab is refused, not joined.
    const answer = await rpc.demo
      .joinWaitlist({ language }, { context: { forUser: userId } })
      .catch(() => ({ joined: false }));
    if (answer.joined) keepJoinedInApp(userId);
    setState(answer.joined ? "joined" : "failed");
  };

  const name = joined ? words.joined : words.join;
  const look = {
    size: "sm",
    variant: joined ? "ghost" : "primary",
    icon: joined ? Check : ListPlus,
    "data-demo-waitlist": "",
    onClick: () => {
      endNudge();
      openDialog();
    },
  } as const;
  const [before, address, after] = words.ask(email);
  const [doneBefore, doneAddress, doneAfter] = words.done(email);
  return (
    <>
      {/* Its icon alone below `lg` (a square, as the section links are there), the icon and name from it. */}
      <Button {...look} label={name} className={`${HIT_AREA} shrink-0 lg:hidden`} />
      <Button {...look} className={`${HIT_AREA} shrink-0 max-lg:hidden`}>
        {name}
      </Button>
      <dialog
        ref={ref}
        className="modal"
        closedby={sending ? "none" : undefined}
        aria-labelledby={titleId}
        onClose={(e) => {
          if (ownClose() && open) return;
          if (sending && open) e.currentTarget.showModal();
          else setOpen(false);
        }}
      >
        <div className="modal-box">
          <h2 id={titleId} className="text-lg font-semibold">
            {words.title}
          </h2>
          {!joined && (
            <p className="mt-2">
              {before}
              <strong className="break-all">{address}</strong>
              {after}
            </p>
          )}
          {/* Both live regions stay mounted, so what is put in them is announced. */}
          <Message tone="success" className="mt-2" data-demo-waitlist-done="">
            {joined && (
              <>
                {doneBefore}
                <strong className="break-all">{doneAddress}</strong>
                {doneAfter}
              </>
            )}
          </Message>
          <Message tone="error" className="mt-2">
            {state === "failed" ? words.failed : null}
          </Message>
          <div className="modal-action flex-wrap">
            {joined ? (
              <Button onClick={() => setOpen(false)}>{kit("kit.close")}</Button>
            ) : (
              <>
                <Button disabled={sending} onClick={() => setOpen(false)}>
                  {kit("kit.cancel")}
                </Button>
                <Button
                  variant="primary"
                  busy={sending}
                  busyLabel={words.joining}
                  onClick={() => void join()}
                >
                  {words.confirm}
                </Button>
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
