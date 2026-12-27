import { foldHead } from "./pageColumns";

// The words by which a line says that a medicine stopped, is held or changed: one list for every reader. Each is
// asked of folded words (`foldHead`).

/** Words of stopping or holding, wherever they stand in a row's lines. */
export const STOP_WORDS =
  /\b(?:stop(?:ped|ping)?|discontinu\w*|hold|held|withh[eo]ld|paus(?:e|ed|ing)|no longer|do not (?:take|resume|restart|continue)|don t take|quit|suspend\w*|ya no|dej[ea]r? de tomar|no tom[ea]r?|descontinu\w*)\b/;
/** Words of a dose that changed. */
export const CHANGE_WORDS =
  /\b(?:increas\w*|decreas\w*|lower\w*|rais\w*|reduc\w*|went (?:up|down)|chang\w*|new dose|aument\w*|baj[ea]\w*|sub[ae]\w*|cambi\w*|dosis nueva)\b/;
export const saysStop = (text: string) => STOP_WORDS.test(foldHead(text));
