import type { StaffDevice } from "@caretook/data/domain";
import type { PushAnswer } from "./notificationsData";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { currentDevice, endPushOnDevice, startPushOnDevice } from "~/lib/admin/pushDevice";
import { installWay, onIosOutsideSafari, STANDALONE_QUERY } from "~/lib/app-shell/install";
import { hasCoarsePointer } from "~/lib/assistant/canDictate";

/** What the browser alone says: it can't, or it can and holds this subscription (or none). */
type Found = "install" | "openSafari" | "unsupported" | "blocked" | { device: StaffDevice | null };

/**
 * Look at the browser. `installWay` itself, not `currentInstallWay`: that
 * answers null on the demo and once an install was seen, and Safari's tab
 * can't have notifications there either.
 */
const lookAtBrowser = async (): Promise<Found> => {
  const here = {
    nav: navigator,
    coarsePointer: hasCoarsePointer(),
    standalone: window.matchMedia(STANDALONE_QUERY).matches,
    target: import.meta.env.BUILD_TARGET,
  };
  if (installWay({ ...here, hasPrompt: false }) === "ios") return "install";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window))
    return onIosOutsideSafari(here) ? "openSafari" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return { device: await currentDevice() };
};

/** Why Turn on stopped short, when the browser isn't blocking it for good. */
const NOT_STARTED = {
  dismissed: "Notifications weren't allowed. Press Turn on again and choose Allow.",
  failed: "This browser couldn't turn notifications on. Reload the page and try again.",
};

export type PushState =
  "checking" | "install" | "openSafari" | "unsupported" | "blocked" | "unknown" | "off" | "on";

/**
 * Notifications on the device in hand: half the browser's (permission and a
 * subscription), half the server's (whether it sends there). Both must say so
 * for it to be on.
 */
export function useDevicePush(publicKey: string | null) {
  const fetcher = useFetcher<PushAnswer>();
  const { submit, data: answer } = fetcher;
  const [found, setFound] = useState<Found | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = useCallback(
    (intent: string, { endpoint, keys }: StaffDevice) =>
      submit({ intent, endpoint, ...(intent === "on" ? keys : {}) }, { method: "post" }),
    [submit],
  );

  /** Keep what the browser says; with a subscription, the server says whether it is on. */
  const keep = useCallback(
    (now: Found) => {
      if (typeof now === "object" && now.device) void send("status", now.device);
      setFound(now);
    },
    [send],
  );

  useEffect(() => {
    if (publicKey) void lookAtBrowser().then(keep);
  }, [publicKey, keep]);

  // The browser's one subscription also carries their event reminders, when those are on (the server says).
  const reminds = useRef(false);

  // The server keeps no such device now, so the browser's subscription has no use, but for event reminders.
  useEffect(() => {
    if (!answer) return;
    if (answer.reminds !== undefined) reminds.current = answer.reminds;
    const ended = (answer.intent === "on" || answer.intent === "off") && !answer.on;
    if (ended && !reminds.current) void endPushOnDevice();
  }, [answer]);

  const device = found !== null && typeof found === "object" ? found.device : null;
  const doing = fetcher.state === "idle" ? null : (fetcher.formData?.get("intent") ?? null);

  const turnOn = async () => {
    if (!publicKey) return;
    setProblem(null);
    // A new subscription would leave event reminders on a dead address.
    if (device && reminds.current) return void send("on", device);
    setStarting(true);
    const started = await startPushOnDevice(publicKey);
    if ("device" in started) {
      setFound(started);
      await send("on", started.device);
    } else if (started.refused === "blocked") setFound("blocked");
    else setProblem(NOT_STARTED[started.refused]);
    setStarting(false);
  };

  const state = (): PushState => {
    if (found === null || doing === "status") return "checking";
    if (typeof found === "string") return found;
    if (!device) return "off";
    // The first Turn on has no answer yet: its button stays, saying so.
    if (!answer) return starting ? "off" : "checking";
    if (answer.on === null) return "unknown";
    return answer.on ? "on" : "off";
  };

  const busy = starting || doing !== null;
  const lastSaid = problem !== null ? { tone: "error" as const, text: problem } : answer?.said;
  return {
    state: state(),
    /** What is under way, for the pressed button's words. */
    doing: starting ? "on" : doing,
    busy,
    /** What the last press came to. */
    said: busy || typeof found === "string" ? undefined : lastSaid,
    look: () => {
      setProblem(null);
      setFound(null);
      void lookAtBrowser().then(keep);
    },
    turnOn: () => void turnOn(),
    turnOff: () => {
      setProblem(null);
      if (device) void send("off", device);
    },
    test: () => {
      setProblem(null);
      if (device) void send("test", device);
    },
  };
}
