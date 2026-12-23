// Tests of the keys that make one undo step of many quick changes.

import { expect, test } from "bun:test";
import { createBurstKeys } from "../../src/editor/burstKeys.ts";

test("changes of the same control within 1 s get the same key", () => {
  let now = 0;
  const keyFor = createBurstKeys(() => now);
  const first = keyFor("volume");
  now = 900;
  expect(keyFor("volume")).toBe(first);
  now = 1800; // 0.9 s after the last change, not after the first
  expect(keyFor("volume")).toBe(first);
});

test("a pause of 1 s or another control gives a new key", () => {
  let now = 0;
  const keyFor = createBurstKeys(() => now);
  const keys = [keyFor("volume")];
  now = 1000;
  keys.push(keyFor("volume"), keyFor("attack"), keyFor("volume"));
  expect(new Set(keys).size).toBe(4);
});

test("two makers never give the same key", () => {
  expect(createBurstKeys()("a")).not.toBe(createBurstKeys()("a"));
});
