import type { HeardDoubt } from "@caretook/data/domain";
import type { Heard, ListenFailure, Take } from "~/lib/native/dictation";
import type { useQuickEntry } from "./useQuickEntry";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { genericOfDrug, heardDoubts, medicineKey } from "@caretook/data/domain";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { dictationHints } from "~/lib/assistant/dictationHints";
import { tooLoud } from "~/lib/assistant/heardLoud";
import { useDrugNames } from "~/lib/medications/drugNames";
import { canListen, listen } from "~/lib/native/dictation";
import { nativePlatform } from "~/lib/native/platform";

type Box = Pick<
  ReturnType<typeof useQuickEntry>,
  "plain" | "text" | "setText" | "context" | "read" | "medications" | "providers"
>;

/** Where a take is: nothing, the phone getting ready, listening, or the words being written after Stop. */
export type MicState = "idle" | "starting" | "listening" | "finishing";

const doubtKey = (doubt: HeardDoubt) =>
  doubt.kind === "otherMedicine" || doubt.kind === "half"
    ? `${doubt.kind}:${doubt.start}:${doubt.heard}`
    : doubt.kind === "noMedicine"
      ? `${doubt.kind}:${doubt.at}`
      : doubt.kind;

/**
 * The box's own microphone: one take at a time, heard by the phone with the group's names as hints. While it
 * listens the words so far are a `preview` only; after Stop the take's own words go into the box after what it
 * holds, by the box's own setter, so they are read as typed words are and nothing is saved. Then it says what
 * to doubt in them (`doubts`, `loud`) until the box empties.
 */
export function useQuickEntryMic(q: Box) {
  const { canLog } = useGroup();
  // store-build(ios): const flag = useFlag("jotMic");
  const flag = useFlag(nativePlatform() === "android" ? "jotMicAndroid" : "jotMic");
  // store-build end
  const [phoneCan, setPhoneCan] = useState(false);
  const [state, setState] = useState<MicState>("idle");
  const [preview, setPreview] = useState("");
  const [heard, setHeard] = useState(false);
  /** What the box held before its first take: the heard words begin after it. */
  const [typed, setTyped] = useState<string | null>(null);
  const [loud, setLoud] = useState(false);
  const [failure, setFailure] = useState<{ kind: ListenFailure; text: string } | null>(null);
  const [kept, setKept] = useState<{ text: string; keys: ReadonlySet<string> }>({
    text: "",
    keys: new Set(),
  });
  const take = useRef<Take | null>(null);
  /** Rises when a take is cancelled, so a start still waiting knows it is over. */
  const turn = useRef(0);
  /** Gives up a start still waiting on the phone. */
  const starting = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const box = useRef(q);
  useEffect(() => {
    box.current = q;
  });

  const wanted = flag && canLog && !q.plain;
  useEffect(() => {
    if (!wanted) return;
    let asked = true;
    void canListen().then((can) => asked && setPhoneCan(can));
    return () => {
      asked = false;
    };
  }, [wanted]);

  // The box emptied (cleared, or saved): what it holds next isn't heard words.
  if (heard && !q.text.trim()) {
    setHeard(false);
    setTyped(null);
    setLoud(false);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      starting.current?.abort();
      void take.current?.cancel();
      take.current = null;
    };
  }, []);

  /** A take's end: its words into the box, or why there are none. */
  const land = useCallback((got: Heard | { failed: ListenFailure | "left" }) => {
    take.current = null;
    if (!mounted.current) return;
    setState("idle");
    setPreview("");
    if ("failed" in got) {
      // Left mid-take: the box is as it was, and the button says the take is over.
      if (got.failed !== "left") setFailure({ kind: got.failed, text: box.current.text });
      return;
    }
    const before = box.current.text.trimEnd();
    box.current.setText(before ? `${before}\n${got.text}` : got.text);
    setHeard(true);
    setTyped((was) => was ?? (before ? `${before}\n` : ""));
    setLoud(tooLoud(got.floor));
  }, []);

  const toggle = useCallback(async () => {
    if (state === "idle") {
      setFailure(null);
      setState("starting");
      const mine = turn.current;
      const giveUp = (starting.current = new AbortController());
      const started = await listen({
        names: dictationHints(box.current.medications, box.current.providers),
        onPreview: (text) => mounted.current && setPreview(text),
        onEnded: land,
        signal: giveUp.signal,
      });
      if (starting.current === giveUp) starting.current = null;
      if (mine !== turn.current) return void ("failed" in started || started.cancel());
      if ("failed" in started) return land(started);
      if (!mounted.current) return void started.cancel();
      take.current = started;
      setState("listening");
    } else if (state === "listening" && take.current) {
      setState("finishing");
      land(await take.current.stop());
    }
  }, [state, land]);

  const cancel = useCallback(() => {
    if (state === "idle" || state === "finishing") return;
    turn.current++;
    starting.current?.abort();
    void take.current?.cancel();
    take.current = null;
    setState("idle");
    setPreview("");
  }, [state]);

  const { names } = useDrugNames();
  /** A medicine the app knows that none of the group's is, by its generic: "Tylenol" is their acetaminophen. */
  const isOther = useMemo(() => {
    const generic = (name: string) => genericOfDrug(name, names);
    const ours = new Set(q.context?.medications.map(({ name }) => medicineKey(name, generic)));
    return (name: string) => generic(name) !== null && !ours.has(medicineKey(name, generic));
  }, [names, q.context]);
  const all = useMemo(
    () =>
      heard && q.context && q.read
        ? // The typed part rewritten, the place is lost: the whole box is doubted, a question too many
          // being the milder error than one withheld.
          heardDoubts(
            q.text,
            q.read,
            q.context,
            typed && q.text.startsWith(typed) ? typed.length : 0,
            isOther,
          )
        : [],
    [heard, typed, q.text, q.read, q.context, isOther],
  );
  const doubts = all.filter((doubt) => kept.text !== q.text || !kept.keys.has(doubtKey(doubt)));

  return {
    /** Whether the button shows: the app on a phone that can listen, that phone's flag on, Jot reading English. */
    able: wanted && phoneCan,
    state,
    toggle: () => void toggle(),
    preview,
    doubts,
    loud: heard && loud,
    // Why it couldn't listen, until the person types instead.
    failure: failure && failure.text === q.text ? failure.kind : null,
    /** The heard words were this medicine, or this number with its half: it takes their place in the line. */
    useName: (doubt: Extract<HeardDoubt, { kind: "otherMedicine" | "half" }>, name: string) =>
      q.setText(q.text.slice(0, doubt.start) + name + q.text.slice(doubt.end)),
    /** The dose was of this medicine: it joins the end of the dose's own line. */
    addName: (doubt: Extract<HeardDoubt, { kind: "noMedicine" }>, name: string) =>
      q.setText(`${q.text.slice(0, doubt.at)} ${name}${q.text.slice(doubt.at)}`),
    /** Something else takes the screen (the scan): a take in hand ends, keeping nothing. */
    cancel,
    /** The heard words are right: not asked again while the line stays as it is. */
    keep: (doubt: HeardDoubt) =>
      setKept((was) => ({
        text: q.text,
        keys: new Set([...(was.text === q.text ? was.keys : []), doubtKey(doubt)]),
      })),
  };
}

export type QuickEntryMic = ReturnType<typeof useQuickEntryMic>;
