// Editing of an instrument's control values.

import { useId } from "react";
import type { JSX, ReactNode } from "react";
import { CONTROL_LIMITS } from "../instruments/model.ts";
import type { ArpeggioName, Controls } from "../instruments/model.ts";
import { Slider } from "../ui/Slider.tsx";

/** A set of controls that a page can show or hide as one. */
export type ControlGroup = "envelope" | "brightness" | "vibrato" | "arpeggio";

/** Properties of `InstrumentControls`. */
export interface InstrumentControlsProps {
  /** Current values. The parent owns these. */
  controls: Controls;
  /** Called with only the changed control. */
  onChange: (changes: Partial<Controls>) => void;
  /** Groups to show. Default: all. Their order here has no effect. */
  groups?: readonly ControlGroup[];
}

/** What each group needs from the applet. */
type GroupProps = Pick<InstrumentControlsProps, "controls" | "onChange">;

/** Name of a control that is a number. */
type NumericControl = keyof typeof CONTROL_LIMITS;

/** Arpeggio menu entries, in display order. */
const ARPEGGIO_OPTIONS: readonly { name: ArpeggioName; text: string }[] = [
  { name: "off", text: "Off" },
  { name: "octave", text: "Octave" },
  { name: "fifth", text: "Fifth" },
  { name: "major", text: "Major" },
  { name: "minor", text: "Minor" },
  { name: "sus4", text: "Sus4" },
];

/** Text for a time in seconds: "5 ms" below one second, "1.20 s" from there. */
function formatTime(seconds: number): string {
  // Round before the comparison, so that 0.9996 s does not become "1000 ms".
  const milliseconds = Math.round(seconds * 1000);
  return milliseconds < 1000 ? `${milliseconds} ms` : `${seconds.toFixed(2)} s`;
}

/** Text for a level 0..1, for example "70%". */
function formatPercent(level: number): string {
  return `${Math.round(level * 100)}%`;
}

/** Text for an amount -1..1, for example "+20%", "0%" or "-20%". */
function formatSignedPercent(amount: number): string {
  const percent = Math.round(amount * 100);
  return percent > 0 ? `+${percent}%` : `${percent}%`;
}

/** Text for a distance in semitones, for example "0.20 st". */
function formatSemitones(semitones: number): string {
  return `${semitones.toFixed(2)} st`;
}

/** Text for a frequency, for example "5.0 Hz". */
function formatHertz(hertz: number): string {
  return `${hertz.toFixed(1)} Hz`;
}

/** Text for the arpeggio speed, for example "12 notes/s". */
function formatNoteRate(rate: number): string {
  return `${Math.round(rate)} notes/s`;
}

/** A slider for one control, with the permitted range of that control. */
function ControlSlider(
  props: GroupProps & {
    name: NumericControl;
    label: string;
    format: (value: number) => string;
    curve?: "linear" | "cubic";
    disabled?: boolean;
  },
): JSX.Element {
  const { controls, onChange, name, label, format, curve, disabled } = props;
  const { min, max } = CONTROL_LIMITS[name];
  return (
    <Slider
      label={label}
      min={min}
      max={max}
      value={controls[name]}
      onChange={(value) => onChange({ [name]: value })}
      format={format}
      curve={curve}
      disabled={disabled}
    />
  );
}

/** The frame and title of a group. */
function Group(props: { legend: string; children: ReactNode }): JSX.Element {
  return (
    <fieldset className="ss-controls-group">
      <legend className="ss-controls-legend">{props.legend}</legend>
      {props.children}
    </fieldset>
  );
}

/** Attack, decay, sustain and release. */
function EnvelopeGroup(props: GroupProps): JSX.Element {
  return (
    <Group legend="Envelope">
      <ControlSlider {...props} name="attack" label="Attack" format={formatTime} curve="cubic" />
      <ControlSlider {...props} name="decay" label="Decay" format={formatTime} curve="cubic" />
      <ControlSlider {...props} name="sustain" label="Sustain" format={formatPercent} />
      <ControlSlider {...props} name="release" label="Release" format={formatTime} curve="cubic" />
    </Group>
  );
}

/** Brightness alone. */
function BrightnessGroup(props: GroupProps): JSX.Element {
  return (
    <Group legend="Brightness">
      <ControlSlider {...props} name="brightness" label="Brightness" format={formatSignedPercent} />
    </Group>
  );
}

/** Depth, rate and delay of the vibrato. */
function VibratoGroup(props: GroupProps): JSX.Element {
  // Without depth there is no vibrato, so the other two have no effect.
  const isOff = props.controls.vibratoDepth === 0;
  return (
    <Group legend="Vibrato">
      <ControlSlider {...props} name="vibratoDepth" label="Vibrato depth" format={formatSemitones} />
      <ControlSlider
        {...props}
        name="vibratoRate"
        label="Vibrato rate"
        format={formatHertz}
        disabled={isOff}
      />
      <ControlSlider
        {...props}
        name="vibratoDelay"
        label="Vibrato delay"
        format={formatTime}
        disabled={isOff}
      />
    </Group>
  );
}

/** The menu of arpeggio patterns. */
function ArpeggioMenu({ controls, onChange }: GroupProps): JSX.Element {
  const id = useId();
  return (
    <div className="ss-select">
      <label className="ss-select-label" htmlFor={id}>
        Arpeggio pattern
      </label>
      <select
        className="ss-select-input"
        id={id}
        value={controls.arpeggio}
        // The options below are the only possible values.
        onChange={(event) => onChange({ arpeggio: event.currentTarget.value as ArpeggioName })}
      >
        {ARPEGGIO_OPTIONS.map(({ name, text }) => (
          <option key={name} value={name}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Pattern and speed of the arpeggio. */
function ArpeggioGroup(props: GroupProps): JSX.Element {
  return (
    <Group legend="Arpeggio">
      <ArpeggioMenu {...props} />
      <ControlSlider
        {...props}
        name="arpeggioRate"
        label="Arpeggio speed"
        format={formatNoteRate}
        disabled={props.controls.arpeggio === "off"}
      />
    </Group>
  );
}

/** Let the user edit control values with sliders and an arpeggio menu. */
export function InstrumentControls(props: InstrumentControlsProps): JSX.Element {
  const { controls, onChange, groups } = props;
  const isShown = (group: ControlGroup) => !groups || groups.includes(group);
  const groupProps = { controls, onChange };

  return (
    <div className="ss-controls">
      {isShown("envelope") && <EnvelopeGroup {...groupProps} />}
      {isShown("brightness") && <BrightnessGroup {...groupProps} />}
      {isShown("vibrato") && <VibratoGroup {...groupProps} />}
      {isShown("arpeggio") && <ArpeggioGroup {...groupProps} />}
    </div>
  );
}
