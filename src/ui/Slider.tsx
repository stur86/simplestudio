// A labelled slider for one number.

import type { JSX } from "react";

/** Properties of `Slider`. */
export interface SliderProps {
  label: string;
  /** Value at the left end. */
  min: number;
  /** Value at the right end. */
  max: number;
  value: number;
  /** Called with the new value for each movement. */
  onChange: (value: number) => void;
  /** Text for a value, for example "120 ms". Default: 2 decimals. */
  format?: (value: number) => string;
  /**
   * How position becomes value. "cubic" gives small values more room, which
   * suits times. Default "linear".
   */
  curve?: "linear" | "cubic";
  disabled?: boolean;
}

/** Number of steps of the native input. Its range is always 0..STEPS. */
const STEPS = 1000;

/** Convert an input step, 0..STEPS, to a value. */
function valueFromStep(step: number, { min, max, curve }: SliderProps): number {
  // min + (max - min) can miss max by a rounding error, but the end must be exact.
  if (step >= STEPS) return max;
  const position = step / STEPS;
  const fraction = curve === "cubic" ? position ** 3 : position;
  return min + fraction * (max - min);
}

/** Convert a value to the nearest input step. A value out of range goes to the nearest end. */
function stepFromValue({ value, min, max, curve }: SliderProps): number {
  // An empty range has no positions, and the division below would give NaN.
  if (max === min) return 0;
  const fraction = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const position = curve === "cubic" ? Math.cbrt(fraction) : fraction;
  return Math.round(position * STEPS);
}

/** Default text for a value: 2 decimals. */
function twoDecimals(value: number): string {
  return value.toFixed(2);
}

/** Let the user change one number. The parent owns the value. */
export function Slider(props: SliderProps): JSX.Element {
  const { label, value, onChange, format = twoDecimals, disabled = false } = props;
  const valueText = format(value);

  return (
    <div className={disabled ? "ss-slider is-disabled" : "ss-slider"}>
      <span className="ss-slider-label">{label}</span>
      <input
        className="ss-slider-input"
        type="range"
        min={0}
        max={STEPS}
        step={1}
        value={stepFromValue(props)}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(event) => onChange(valueFromStep(Number(event.currentTarget.value), props))}
      />
      <span className="ss-slider-value">{valueText}</span>
    </div>
  );
}
