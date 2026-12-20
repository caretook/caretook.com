import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../../test/device";
import { currentHourTime } from "~/lib/core/timeOfDay";
import { applyLanguage } from "~/lib/i18n/language";
import { TimeSelect } from "./TimeSelect";

// The hour-first picker: a new time is this hour at :00 in the zone it's given,
// a saved off-grid time survives until changed, and what it submits is "HH:MM".

const submitted = (form: HTMLFormElement | null) => (form ? new FormData(form).get("time") : undefined);
const FORM = () => document.querySelector<HTMLFormElement>("form");
const hour = () => page.getByRole("combobox", { name: "Time hour" });
const hour0 = async () => {
  const first = page.getByRole("combobox").first();
  await expect.element(first).toBeInTheDocument();
  return first;
};
const minute = () => page.getByRole("combobox", { name: "Time minute" });
const minutes = () => [...minute().element().querySelectorAll("option")].map((o) => o.value);

/** A select's own width: what it takes with room to spare, its longest option whole. */
const ownWidth = (select: HTMLSelectElement) => {
  const copy = select.cloneNode(true) as HTMLSelectElement;
  copy.style.cssText = "position: absolute; width: auto; flex: none; min-width: 0";
  select.parentElement!.append(copy);
  const width = copy.getBoundingClientRect().width;
  copy.remove();
  return width;
};

describe("TimeSelect", () => {
  afterEach(() => applyLanguage("en"));

  test("at the narrowest a form gives it (w-48), Spanish's longest hour, '12 p.m.', shows whole (B-3090)", async () => {
    await applyLanguage("es");
    await renderInRouter(
      <form>
        <TimeSelect name="time" label="Hora" labelHidden className="w-48" defaultValue="12:00" />
      </form>,
    );
    const select = (await hour0()).element() as HTMLSelectElement;
    expect(select.selectedOptions[0]?.textContent).toBe("12 p.m.");
    expect(select.getBoundingClientRect().width).toBeGreaterThanOrEqual(ownWidth(select));
    // The minute takes only its own room, leaving the rest to the hour.
    const minuteSelect = select.nextElementSibling as HTMLSelectElement;
    expect(minuteSelect.getBoundingClientRect().width).toBeCloseTo(ownWidth(minuteSelect), 0);
  });

  test("a new picker shows the current hour at :00 and offers 00, 15, 30 and 45", async () => {
    await renderInRouter(
      <form>
        <TimeSelect name="time" label="Time" />
      </form>,
    );
    const now = currentHourTime(Intl.DateTimeFormat().resolvedOptions().timeZone);
    await expect.element(hour()).toHaveValue(now.slice(0, 2));
    await expect.element(minute()).toHaveValue("00");
    expect(minutes()).toEqual(["00", "15", "30", "45"]);
    expect(submitted(FORM())).toBe(now);
  });

  test("a saved 08:10 shows and submits as 08:10 until changed; a new hour keeps its minute", async () => {
    await renderInRouter(
      <form>
        <TimeSelect name="time" label="Time" defaultValue="08:10" />
      </form>,
    );
    await expect.element(minute()).toHaveValue("10");
    expect(minutes()).toEqual(["00", "10", "15", "30", "45"]);
    expect(submitted(FORM())).toBe("08:10");

    await userEvent.selectOptions(hour(), "09");
    expect(submitted(FORM())).toBe("09:10");
    await userEvent.selectOptions(minute(), "15");
    expect(submitted(FORM())).toBe("09:15");
    expect(minutes()).toEqual(["00", "15", "30", "45"]);
  });

  test("an optional one starts empty; an hour sets it at :00; No time clears it", async () => {
    const Controlled = () => {
      const [time, setTime] = useState("");
      return (
        <form>
          <TimeSelect name="time" label="Time" optional value={time} onChange={setTime} />
        </form>
      );
    };
    await renderInRouter(<Controlled />);
    expect(submitted(FORM())).toBe("");
    await expect.element(minute()).toBeDisabled();
    await userEvent.selectOptions(hour(), "17");
    expect(submitted(FORM())).toBe("17:00");
    await userEvent.selectOptions(hour(), "");
    expect(submitted(FORM())).toBe("");
  });

  test("the current hour is the zone's it is given, not the device's; disabled, it submits nothing", async () => {
    await renderInRouter(
      <>
        <form>
          <TimeSelect name="time" label="Time" timeZone="Asia/Tokyo" />
        </form>
        <form>
          <TimeSelect name="time" label="Time" defaultValue="08:00" disabled />
        </form>
      </>,
    );
    const forms = [...document.querySelectorAll("form")];
    expect(submitted(forms[0] ?? null)).toBe(currentHourTime("Asia/Tokyo"));
    expect(submitted(forms[1] ?? null)).toBeNull();
  });
});
