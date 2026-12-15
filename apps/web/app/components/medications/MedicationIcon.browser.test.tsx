import { describe, expect, test } from "vitest";

import { textContrast } from "../../../test/contrast";
import { renderInRouter } from "../../../test/device";
import { MedicationIcon } from "./MedicationIcon";

describe.each(["light", "dark"] as const)("the medication icon in %s", (theme) => {
  test.each(["bg-base-100", "bg-base-200"])("reads at 3:1 on its tint over %s", async (surface) => {
    await renderInRouter(
      <div className={surface}>
        <MedicationIcon />
      </div>,
      { theme },
    );
    const pill = document.querySelector("[data-medication-icon] svg")!;
    const contrast = textContrast(pill);
    expect(contrast).toBeGreaterThanOrEqual(3);
  });
});
