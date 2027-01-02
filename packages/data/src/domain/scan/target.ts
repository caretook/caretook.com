import type { PanelSigns } from "./factsPanel";
import type { KnowsWord, ScanBox, ScanLine, ScanText } from "./scanText";
import type { TurnLook, TurnHandover, TurnSpec } from "./turn";

/** One thing a target looks for. */
export type ScanField<Key extends string = string> = {
  key: Key;
  /** What it is, for a phone's model: English, whatever the screen's language. */
  hint: string;
  /** A model's answer as a reading has it, or null for one that can't be this field's. */
  accept?: (value: string) => string | null;
  /** Whether the text read holds the value; left out, its own words must be there (`isInText`). */
  prove?: (value: string, text: string) => boolean;
  /** Read for the draft, not shown or asked of a model. */
  quiet?: true;
  /** Shown, but never asked of a model: only the rules can tell it well enough. */
  rulesOnly?: true;
  /** The quiet field to show, unticked, while this one isn't sure. */
  unsureShows?: Key;
  /** The form most needs it: a scan has enough to hand off once every such field has a value (`hasEnough`). */
  needed?: true;
  /**
   * Most things of the kind show it (a bottle's refills): a scan goes on for it, and is never all read without it.
   * Some have none, so its lack is no doubt and Done never waits for it.
   */
  wanted?: true;
  /** Says which record it is (a prescription's number): the next scan that reads the same value is the same one. */
  tells?: true;
  /**
   * Words of the value that make it another one, and that a row cut short loses ("ER"). A view that reads the whole
   * value with them is believed over a longer look without: see `liveReading`.
   */
  keeps?: {
    /** The words of a row, or of a value, that may be such: a view with none isn't read by itself. */
    words(text: string): readonly string[];
    /** Whether `said` is `stands` and such words more, nothing else. */
    more(stands: string, said: string): boolean;
  };
  /**
   * What a live scan's readings of the view alone must say of the value for it to stand with no "?": that one read
   * it whole (`once`: directions put together from pieces of several views can be a sentence no label says), or that
   * two did, and at least half of those that read the field at all (`mostly`: a misread shop is a few views' word
   * against many).
   */
  views?: "once" | "mostly";
  /** Marks one record off from another (a medicine's name, its strength): a scan that reads another value is another one. */
  marks?: true;
};

/**
 * Each field's value, or nothing. `unsure`: the fields not settled. A label's has no value (seen with more than
 * one); a page row's may have one, the value its row's doubt is about (`ScanRow.byField`).
 */
export type Reading<Key extends string = string> = {
  values: Partial<Record<Key, string>>;
  unsure: readonly Key[];
  /**
   * The fields filled as read that may not be right: each has a value, shown with a "?" and never as sure. Set at
   * every reading, a live view's too.
   */
  doubt?: readonly Key[];
  /**
   * Those of `doubt`, never another, whose doubt is a row cut at its start or end: turning the label cures it.
   * The rest (a garbled word, a step missing) are the person's to correct.
   */
  cut?: readonly Key[];
  /**
   * Those of `doubt` that are a guess (a shop no row calls a pharmacy): one never takes the place of a value that
   * stands with no doubt on it.
   */
  guessed?: readonly Key[];
  /**
   * Those of `doubt` and `cut` that are there only because the value was read off the edge of view: more of it
   * may stand beyond, and a turn shows it. A still's reading shows them as any doubt. A live scan weighs its
   * readings as if they had none (which value stands never depends on the edge) and carries the mark beside.
   */
  edge?: readonly Key[];
  /**
   * Those of `doubt` that hold though an earlier look read the value clean: what came into view since says there is
   * more to it (a release after the name that can't be told from a doctor's title).
   */
  asks?: readonly Key[];
  /** The `wanted` fields this one hasn't, by what it says of itself (a box sold over the counter has no refills). */
  absent?: readonly Key[];
  /** The fields a phone's model filled, held to less than what the rules read. */
  found?: readonly Key[];
};

/**
 * What a scan looks for, as data: the camera, the screen and the checks know no
 * target. What reading it needs beyond the text (lists, the time) is given when
 * the target is made. This one answers with one draft: a label.
 */
export type ScanTarget<Key extends string = string, Draft = unknown> = {
  fields: readonly ScanField<Key>[];
  rows: "one";
  read(text: ScanText): Reading<Key>;
  /** Whether rows of this print start, or end, with the word whole: where they do, the edge of view cut nothing (`cutEnds`). */
  knowsWord?: KnowsWord;
  /** A live scan counts its looks over one turn, and decides once at its end (`turnStep`), in place of filling as it reads. */
  turn?: TurnSpec<Key> & {
    /** What one view, `reading` read from it alone, says for the count. */
    look(text: ScanText, reading: Reading<Key>): TurnLook<Key>;
    /** Whether a view shows its facts panel whole, in `frame`, the picture in the lines' own places: for a photo by itself. */
    whole?(lines: readonly ScanLine[], frame: ScanBox): PanelSigns;
    /** Whether the front may still say something its name isn't: a drink's size, where its panel says none. */
    owes?(draft: Draft): boolean;
  };
  /**
   * `text`: what the reading was read from, where the draft says which printed row each value came from. `turned`:
   * what a turn has beside its reading.
   */
  toDraft(reading: Reading<Key>, text?: ScanText, turned?: TurnHandover<Key>): Draft;
  /** The camera's own photo of a thing it was reading, joined with what it had read of it by then. */
  join?(live: Draft, photo: Draft): Draft;
};

/**
 * One of a page's entries. `source`: the printed lines it came from, as printed. `doubt`: why it can't be taken
 * as read though each value may be right: the page says it is `stopped`, or what belongs to it is `unsure`
 * (words nothing took, lines that ran together, a name with nothing beside it), or its `page` speaks of state
 * somewhere (a medicine stopped, held or changed) in a way that may be meant of any row: such a row is as sure
 * as it reads, and still not taken unseen. `missed`: no entry at all, but a printed line no entry took that looks
 * like one (a medicine's name, a strength): offered under the entries for the person to add, never counted as read.
 */
export type ScanRow<Key extends string = string> = {
  reading: Reading<Key>;
  source: string;
  /** Which of the scan's photos it was read from: the only one where it isn't said, none below 0. */
  photo?: number;
  /**
   * `past`: the page lists it as an earlier result, so it is for a look whatever its values. `choice`: nothing in it
   * is in doubt, but taking it is the person's to choose: it stands unticked among its kind and asks nothing.
   */
  doubt?: "stopped" | "unsure" | "page" | "past" | "missed" | "choice";
  /** The `unsure` doubt is all in the values `reading.unsure` names: those answered, the row is as read. */
  byField?: true;
  /**
   * One record's printed row(s) by value, where its `source` is never shown whole: only the row the value in
   * hand was read from is. A value with none has no row to show.
   */
  from?: Partial<Record<Key, string>>;
  /** By a value that is a record the group has already: that record's id. It opens answered, and is changed as an answer. */
  picked?: Partial<Record<Key, string>>;
  /** Its line is no plain current order (a dose given, held or refused, a word nobody knows): it changes no entry. */
  told?: true;
  /** How many entries of the page this row was made from, where more than one (a medicine printed twice). */
  entries?: number;
  /**
   * Why its page has no sure row, to say once over the rows, with the printed lines that did it (on a `page` row,
   * and on a row with a doubt of its own whose page is held too, so the line shows even where every row waits):
   * one that speaks of a `state` no row took as its own (a stopped medicine), an `unread` one that no row took
   * and that is of no harmless kind, or lines of directions whose `order` among the medicines isn't proved (none
   * to show). An `aside` is unread lines none of which holds a word of stopping or changing: shown word for word,
   * the person may say they change nothing, and its rows are then as sure as they read.
   * An `ask` (a try, `ListLists.ask`) is one question for the whole list: the unread lines no row holds, and
   * whether any of them stops or changes a medicine.
   */
  why?: {
    kind: "state" | "unread" | "aside" | "order" | "ask";
    lines: readonly string[];
    /** The order of directions isn't proved either, on a page held for lines too. */
    order?: true;
    /** With `ListLists.ask`, on a page it doesn't ask of: the lines in which the rules see a stop or a change. */
    changes?: readonly string[];
  };
};

/** What a scan looks for on a whole page, as data: a draft for each entry, from a still or pasted text only. */
export type ScanListTarget<Key extends string = string, Draft = unknown> = {
  fields: readonly ScanField<Key>[];
  rows: "many";
  readRows(text: ScanText): readonly ScanRow<Key>[];
  /**
   * What a text that lists nothing still names, a row each and each a question (never ticked unseen): for a
   * place that offers this reading of a text no reader took. None when it names too little to offer.
   */
  readMentions?(text: ScanText): readonly ScanRow<Key>[];
  toDraft(reading: Reading<Key>): Draft;
};
