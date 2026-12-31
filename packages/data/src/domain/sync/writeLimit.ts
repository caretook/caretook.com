// What one write may upload, shared by the server and the device. Pure and
// client-safe.

/** Ops per upload request, unless every op is one write (then up to `SYNC_WRITE_LIMIT`). */
export const SYNC_BATCH_LIMIT = 100;

/**
 * The most ops one write (one save's local transaction) may hold: a request
 * holds up to `SYNC_BATCH_LIMIT`, or a single write alone up to this. Pinned
 * against the largest device write, a daily series split over the full
 * window (`deviceWrites.browser.test.tsx`).
 */
export const SYNC_WRITE_LIMIT = 1000;

/**
 * The device's flag on a split's standing-claim copy (`appointment_series_role`)
 * whose series PUT the server applied in an earlier request of the same drain
 * (a write over the limit resent op by op after a 400, or retried after a
 * failure): the server takes it as made in this upload. Every other check on
 * the copy still applies (the actor made the series lately, along a split).
 */
export const SERIES_SENT_METADATA = "seriesRole:seriesSent";

/**
 * How long after making a series its creator may still copy claims onto it in
 * a later write or request: the server's check, and how long a device keeps a
 * series it sent for flagging a copy (`SERIES_SENT_METADATA`).
 */
export const SPLIT_COPY_WINDOW_MS = 60 * 60_000;
