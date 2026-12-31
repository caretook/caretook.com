import type { NavigateFunction } from "react-router";
import type { DeviceRoute } from "../../../test/device";

import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";

let navigate: NavigateFunction;
function Nav() {
  const now = useNavigate();
  useLayoutEffect(() => {
    navigate = now;
  }, [now]);
  return null;
}

/** These routes, with `changePage` working from the first of them. */
export const withPageChange = ([first, ...rest]: readonly DeviceRoute[]): DeviceRoute[] => {
  const Screen = first!.module.default!;
  const module = {
    ...first!.module,
    default: (props: object) => (
      <>
        <Nav />
        <Screen {...props} />
      </>
    ),
  };
  return [{ ...first!, module }, ...rest];
};

/** The page changes with nobody tapping anything on it, as by the browser's Back. */
export const changePage = (to: string) => void navigate(to);
