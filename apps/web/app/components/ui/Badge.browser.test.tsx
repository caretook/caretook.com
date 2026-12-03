import { Star } from "lucide-react";
import { describe, expect, test } from "vitest";

import { renderInRouter } from "../../../test/device";
import { Badge } from "./index";

describe("Badge", () => {
  test("passes its data hooks through and takes a decorative icon", async () => {
    await renderInRouter(
      <Badge tone="primary" icon={Star} data-badge="primary">
        Primary contact
      </Badge>,
    );
    const badge = document.querySelector<HTMLElement>('[data-badge="primary"]')!;
    expect(badge.textContent).toBe("Primary contact");
    expect(badge.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
