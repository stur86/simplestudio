// Tests of the field that reports a value only when the user has finished.

import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { CommitField } from "../../src/ui/CommitField.tsx";

afterEach(cleanup);

/** Render a field with the value "one". */
function setUp() {
  const onCommit = mock((_text: string) => {});
  const view = render(<CommitField label="Name" value="one" onCommit={onCommit} />);
  const input = view.getByLabelText("Name") as HTMLInputElement;
  const type = (text: string) => fireEvent.change(input, { target: { value: text } });
  return { onCommit, input, type };
}

describe("CommitField", () => {
  test("does not report while the user types", () => {
    const { onCommit, input, type } = setUp();
    type("two");
    expect(input.value).toBe("two");
    expect(onCommit).not.toHaveBeenCalled();
  });

  test.each([
    ["Enter", (input: HTMLElement) => fireEvent.keyDown(input, { key: "Enter" })],
    ["blur", (input: HTMLElement) => fireEvent.blur(input)],
  ])("reports once on %s, then shows the value of the parent", (_name, finish) => {
    const { onCommit, input, type } = setUp();
    type("two");
    finish(input);
    fireEvent.blur(input);
    expect(onCommit.mock.calls).toEqual([["two"]]);
    expect(input.value).toBe("one");
  });

  test("does not report an unchanged value", () => {
    const { onCommit, input, type } = setUp();
    type("two");
    type("one");
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
  });

  test("Escape puts the value back", () => {
    const { onCommit, input, type } = setUp();
    type("two");
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(input.value).toBe("one");
    expect(onCommit).not.toHaveBeenCalled();
  });
});
