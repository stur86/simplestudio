// Access to the values of the last render from handlers that live longer.

import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

/**
 * Keep the value of the last render in a ref. It is set before the browser can send
 * the next event, so a window listener never sees old callbacks.
 */
export function useLatest<Value>(value: Value): RefObject<Value> {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  return latest;
}
