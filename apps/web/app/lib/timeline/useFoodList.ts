import type { FoodName } from "@caretook/data/domain";

import { useEffect, useState } from "react";
import { useLanguage } from "../i18n/useText";
import { errorKind } from "../scan/errorKind";

const NONE: readonly FoodName[] = [];

/** The plain names of everyday foods and drinks, in the app's language. None until the file is here, or while not `on`. */
export function useFoodList(on = true): readonly FoodName[] {
  const spanish = useLanguage() === "es";
  const [list, setList] = useState<{ spanish: boolean; names: readonly FoodName[] } | null>(null);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    import("./foodList").then(
      ({ foodList }) => gone || setList({ spanish, names: foodList(spanish) }),
      // The group's own are still offered, and any name can be typed.
      (error: unknown) => console.warn("The list of foods didn't load", errorKind(error)),
    );
    return () => void (gone = true);
  }, [on, spanish]);
  return list?.spanish === spanish ? list.names : NONE;
}
