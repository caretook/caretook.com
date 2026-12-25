/**
 * The noise floor (dBFS; nearer 0 is louder) above which a room is too loud to trust what was heard. A quiet
 * room measured -45 to -43, and a TV or a running tap -43 to -31 without costing a name, so a lower number
 * would nag.
 */
export const LOUD_FLOOR_DB = -30;

/** Was the room too loud under the voice? A floor the phone couldn't measure says no. */
export const tooLoud = (floor: number): boolean => Number.isFinite(floor) && floor > LOUD_FLOOR_DB;
