// The Spanish the app's screens need besides: one lazy chunk, named after this file.
import { labels as labelsEnglish } from "../en/labels";
import labels from "./labels";
import planText from "./planText";
import passText from "./passText";
import medicationText from "./medicationText";

export default [{ ...labels, english: labelsEnglish }, planText, passText, medicationText];
