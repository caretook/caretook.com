// What the sync service's stream brought this page, and since when it has
// waited for more: PowerSync never says that a connection has gone quiet, so
// the page that syncs watches for it here (./syncTurn). Times, counts and
// sizes only, never what a piece holds.

/** The sync streams this page read itself, all together (times by `performance.now()`). */
export type StreamFigures = {
  /** When a stream was last asked for (null: none seen). */
  openedAt: number | null;
  /** Whether that one's response has started. */
  answered: boolean;
  /** When the latest piece arrived, of any stream. */
  latestAt: number | null;
  pieces: number;
  bytes: number;
  /**
   * When the read now waiting for a piece began (null: none waits, as while
   * the last piece is being saved). By the wall clock (`Date.now()`): the
   * page's own can stand still while a phone sleeps.
   */
  readingSince: number | null;
};

type Page = { fetch: typeof fetch };

const NONE_SEEN: Readonly<StreamFigures> = {
  openedAt: null,
  answered: false,
  latestAt: null,
  pieces: 0,
  bytes: 0,
  readingSince: null,
};

/** The read each recorder saw begin last. */
const latestRead = new WeakMap<StreamFigures, object>();

const recorded = new WeakMap<object, StreamFigures>();

/** What `page`'s recorder has noted: nothing seen without one, or where the sync runs in a shared worker. */
export const streamFigures = (page: object): Readonly<StreamFigures> => recorded.get(page) ?? NONE_SEEN;

/**
 * Note when the sync service's streams bring `page` something, and how much,
 * by wrapping its `fetch` (once). The request, the response and the stream
 * stay as they are: the reader's caller gets the very promises it would have.
 */
export const recordStream = (page: Page, syncUrl: string): void => {
  if (recorded.has(page)) return;
  const figures: StreamFigures = { ...NONE_SEEN };
  recorded.set(page, figures);
  const streamUrl = `${syncUrl.replace(/\/+$/, "")}/sync/stream`;
  const passOn = page.fetch;
  page.fetch = (input, init) => {
    const answer = passOn.call(page, input, init);
    if (urlOf(input).split("?")[0] !== streamUrl) return answer;
    figures.openedAt = performance.now();
    figures.answered = false;
    return answer.then((response) => {
      figures.answered = true;
      if (response.body) noteReads(response.body, figures);
      return response;
    });
  };
};

const urlOf = (input: RequestInfo | URL) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

/** Have the body's readers note each piece they read, and since when they wait for one. */
const noteReads = (body: ReadableStream<Uint8Array>, figures: StreamFigures) => {
  type GetReader = (options?: ReadableStreamGetReaderOptions) => ReadableStreamDefaultReader<Uint8Array>;
  const getReader = body.getReader.bind(body) as GetReader;
  const noting: GetReader = (options) => {
    const reader = getReader(options);
    const read = reader.read.bind(reader);
    reader.read = (...args) => {
      const piece = read(...args);
      const mine = {};
      latestRead.set(figures, mine);
      figures.readingSince = Date.now();
      // Not once a newer read waits: an ended stream's may settle after the next one's began.
      const settled = () => {
        if (latestRead.get(figures) === mine) figures.readingSince = null;
      };
      // Beside the caller's own wait, which an error reaches as before.
      piece.then(({ value }) => {
        settled();
        if (!value) return;
        figures.latestAt = performance.now();
        figures.pieces += 1;
        figures.bytes += value.byteLength;
      }, settled);
      return piece;
    };
    return reader;
  };
  body.getReader = noting as typeof body.getReader;
};
