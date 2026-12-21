import type { AdminApi } from "~/.server/admin";

import { ORPCError } from "@orpc/client";
import { formString } from "../../../lib/core/form";
import { adminFailure } from "../adminForms";

// What /admin/notifications's action does, given the API (the route passes
// `api.admin.push` as the signed-in staff member; the component tests pass a
// stub). No server imports at run time.

export type PushApi = Pick<AdminApi["admin"]["push"], "status" | "turnOn" | "turnOff" | "test">;

/**
 * What a post answers: whether notifications are now on for the device (null
 * when that couldn't be learned), and what to say, if anything.
 */
export type PushAnswer = {
  intent: string;
  on: boolean | null;
  /** Whether the browser's subscription carries their event reminders too, when the server said. */
  reminds?: boolean;
  said?: { tone: "success" | "error"; text: string };
};

type TestResult = Awaited<ReturnType<PushApi["test"]>>["result"];

const TESTED: Record<TestResult, Omit<PushAnswer, "intent">> = {
  sent: { on: true, said: { tone: "success", text: "Test sent. It shows on this device in a moment." } },
  failed: {
    on: true,
    said: {
      tone: "error",
      text: "The test couldn't be sent. Try again in a minute. If it still fails, turn notifications off and on again.",
    },
  },
  gone: {
    on: false,
    said: {
      tone: "error",
      text: "This device had stopped taking notifications, so they're off now. Turn them on again.",
    },
  },
  off: { on: false, said: { tone: "error", text: "Notifications were already off for this device." } },
};

/** Whether the device is on after a refusal: as it was before the post. */
const ON_AFTER_REFUSAL: Record<string, boolean> = { on: false, off: true, test: true };

/** Run the posted intent, one call each: `status`, `on`, `off` or `test`. */
export const pushAction = async (form: FormData, api: PushApi): Promise<PushAnswer> => {
  const intent = formString(form, "intent");
  const endpoint = formString(form, "endpoint");
  try {
    switch (intent) {
      case "status":
        return { intent, ...(await api.status({ endpoint })) };
      case "on": {
        const keys = { p256dh: formString(form, "p256dh"), auth: formString(form, "auth") };
        return { intent, on: (await api.turnOn({ endpoint, keys })).on };
      }
      case "off":
        return { intent, ...(await api.turnOff({ endpoint })) };
      case "test":
        return { intent, ...TESTED[(await api.test({ endpoint })).result] };
      default:
        return {
          intent,
          on: null,
          said: { tone: "error", text: "Something went wrong. Reload and try again." },
        };
    }
  } catch (e) {
    const failure = adminFailure(e);
    // The one input is the browser's own subscription: refused, it is on a push service we don't send to.
    const unknownService = e instanceof ORPCError && e.code === "BAD_REQUEST";
    if (unknownService && intent === "status") return { intent, on: false };
    const text = unknownService
      ? "Caretook can't send notifications to this browser. Try another one."
      : failure.ok
        ? ""
        : failure.error;
    return { intent, on: ON_AFTER_REFUSAL[intent] ?? null, said: { tone: "error", text } };
  }
};
