import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { closeDevices, renderWithDevice } from "../../../test/device";
import { useRememberedQuery } from "./useRememberedQuery";

// A tile's query that changes under it (its day moved on at midnight): what it
// shows until the new query answers.

type Row = { title: string };
/** A loader's read, the same array for as long as the page is open. */
const LOADED: Row[] = [{ title: "from the loader" }];
const seen: string[] = [];

const Tile = () => {
  const [day, setDay] = useState(1);
  const query = { sql: "SELECT title FROM todo WHERE ? > 0 ORDER BY id", params: [day] };
  const { value, fresh } = useRememberedQuery<Row>({ groupId: "a-group", name: "aTile" }, query, LOADED);
  const said = `day ${day}: ${value?.map((row) => row.title).join(", ")}${fresh ? "" : " (not fresh)"}`;
  seen.push(said);
  return (
    <>
      <p>{said}</p>
      <button onClick={() => setDay(2)}>Midnight</button>
    </>
  );
};

afterEach(closeDevices);

test("when only the query changes, the last answer stays up, not fresh, and never the loader's older rows", async () => {
  const d = await renderWithDevice({ element: <Tile /> });
  await d.db.powersync.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'logged since')");
  await expect.element(d.screen.getByText("day 1: logged since")).toBeVisible();
  await d.screen.getByText("Midnight").click();
  await expect.element(d.screen.getByText("day 2: logged since", { exact: true })).toBeVisible();
  const later = seen.filter((said) => said.startsWith("day 2"));
  expect(later[0]).toBe("day 2: logged since (not fresh)");
  expect(later.join()).not.toContain("from the loader");
});
