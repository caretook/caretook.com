import { useKeptFilesRunner } from "~/lib/documents/keptFiles";

/** Keeps the user's wanted documents on the device and uploads the waiting ones. Renders nothing. */
export function KeptFilesRunner({ userId }: { userId: string }) {
  useKeptFilesRunner(userId);
  return null;
}
