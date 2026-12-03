import { useId, useState } from "react";
import type { ChangeEvent, CSSProperties, ReactNode } from "react";
import type { NumLike } from "../../types/journey";
import { cn } from "../../utils/cn";
import "./RangeSlider.css";

export interface RangeSliderProps {
  label?: ReactNode;
  /** Current value; form state may hold it as a numeric string. */
  value: NumLike;
  displayValue?: ReactNode;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  minLabel?: ReactNode;
  maxLabel?: ReactNode;
  accentColor?: string;
  prefix?: ReactNode;
  suffix?: ReactNode;
  /** Spoken value for the slider, for example "$25,000" (defaults to displayValue when it is text). */
  valueText?: string;
  /** Accessible name when there is no visible `label`. */
  ariaLabel?: string;
  id?: string;
}

/**
 * Range slider (DS-13): a real input[type=range] (role slider, arrow keys, Home / End, Page Up /
 * Down) on a visible --border2 track, with an optional labelled side input for typing the value.
 */
export function RangeSlider({
  label, value, displayValue, min, max, step = 1, onChange, minLabel, maxLabel, accentColor, prefix, suffix, valueText, ariaLabel, id,
}: RangeSliderProps) {
  const auto = useId().replace(/:/g, "");
  const labelId = `${id ?? auto}-label`;
  const rangeId = `${id ?? auto}-range`;
  const inputId = `${id ?? auto}-input`;
  const [draft, setDraft] = useState<string | null>(null);

  const n = Number(value) || 0;
  const pct = Math.max(0, Math.min(100, ((n - min) / (max - min)) * 100));
  const snap = (x: number) => Math.round(Math.min(max, Math.max(min, x)) / step) * step;

  const commit = (raw: string | null) => {
    const v = parseInt(raw ?? "", 10);
    setDraft(null);
    if (!isNaN(v)) onChange(snap(v));
  };

  const handleTextChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^0-9]/g, "");
    setDraft(raw);
    const v = parseInt(raw, 10);
    if (!isNaN(v) && v >= min && v <= max) onChange(Math.round(v / step) * step);
  };

  const hasSideInput = prefix !== undefined || suffix !== undefined;
  const inputDisplayValue = draft ?? (prefix ? n.toLocaleString("en-AU") : String(value));
  const spoken = valueText ?? (typeof displayValue === "string" ? displayValue : undefined);

  const track = (
    <div className="rs-track-outer" style={{ "--rs-pct": `${pct}%`, ...(accentColor ? { "--rs-fill": accentColor } : {}) } as CSSProperties}>
      <input
        id={rangeId}
        type="range"
        className="rs-input"
        min={min}
        max={max}
        step={step}
        value={n}
        aria-labelledby={label ? labelId : undefined}
        aria-label={label ? undefined : ariaLabel ?? "Value"}
        aria-valuetext={spoken}
        onChange={e => onChange(snap(Number(e.target.value)))}
      />
    </div>
  );

  const minmax =
    minLabel || maxLabel ? (
      <div className="range-minmax" aria-hidden="true">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    ) : null;

  return (
    <div className="range-wrap">
      <div className="range-header">
        {/* With a side input the visible label names the text box (and the slider via aria-labelledby). */}
        {label ? <label id={labelId} className="range-label" htmlFor={hasSideInput ? inputId : rangeId}>{label}</label> : <span />}
        {!hasSideInput && displayValue !== undefined && (
          <span className="range-val" aria-hidden="true">{displayValue}</span>
        )}
      </div>

      {hasSideInput ? (
        <div className="range-body-row">
          <div className="range-track-wrap">
            {track}
            {minmax}
          </div>
          <div className="range-side-input">
            <div className="range-field">
              {prefix && <span className="range-field-prefix" aria-hidden="true">{prefix}</span>}
              <input
                id={inputId}
                className={cn("range-field-input")}
                aria-label={label ? undefined : ariaLabel}
                inputMode="numeric"
                value={inputDisplayValue}
                onChange={handleTextChange}
                onFocus={(e) => {
                  setDraft(String(value));
                  e.target.select();
                }}
                onBlur={() => commit(draft)}
                onKeyDown={(e) => e.key === "Enter" && commit(draft)}
              />
              {suffix && <span className="range-field-suffix" aria-hidden="true">{suffix}</span>}
            </div>
          </div>
        </div>
      ) : (
        <>
          {track}
          {minmax}
        </>
      )}
    </div>
  );
}
