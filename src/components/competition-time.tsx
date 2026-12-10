"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import "./competition-time.css";

const digits = (n: number) => n.toString().padStart(2, "0");

function Wheel({ label, count, value, set }: {
  label: string;
  count: number;
  value: number;
  set: (value: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const height = () => ref.current?.firstElementChild?.getBoundingClientRect().height || 44;
  const move = (n: number) => {
    const index = Math.max(0, Math.min(n, count - 1));
    if (ref.current) ref.current.scrollTop = index * height();
    set(index);
  };

  // Set the initial position only after the native dialog has a layout.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = height() * value;
  }, []);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowDown: value + 1, ArrowUp: value - 1,
      PageDown: value + 5, PageUp: value - 5, Home: 0, End: count - 1,
    };
    if (Object.hasOwn(steps, event.key)) {
      event.preventDefault();
      move(steps[event.key]);
    }
  };

  return (
    <div className="cp-wheel-column">
      <span aria-hidden="true">{label}</span>
      <div
        ref={ref}
        className="cp-wheel"
        tabIndex={0}
        role="spinbutton"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={count - 1}
        aria-valuenow={value}
        aria-valuetext={digits(value)}
        onKeyDown={onKey}
        onScroll={e => set(Math.min(count - 1, Math.max(0, Math.round(e.currentTarget.scrollTop / height()))))}
      >
        {Array.from({ length: count }, (_, n) => (
          <div key={n} aria-hidden="true" data-selected={n === value} onClick={() => move(n)}>{digits(n)}</div>
        ))}
      </div>
    </div>
  );
}

/** A 24-hour wall clock. The form sends only HH:mm, without timezone conversions. */
export function CompetitionTime({ id, name, initialValue, onPick, required, label }: {
  id: string;
  name: string;
  initialValue?: string;
  onPick?: (value: string) => void;
  required: boolean;
  label: string;
}) {
  const [value, setValue] = useState(initialValue || "");
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState(12);
  const [minute, setMinute] = useState(0);
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function show() {
    const [h, m] = (value || "12:00").split(":").map(Number);
    setHour(h);
    setMinute(m);
    dialog.current?.showModal();
    setOpen(true);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  function save() {
    const chosen = digits(hour) + ":" + digits(minute);
    setValue(chosen);
    onPick?.(chosen);
    dialog.current?.close();
  }

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <button
        ref={trigger}
        type="button"
        id={id}
        className="cp-time-toggle hs-input mt-2.5"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label + (required ? " Required. " : " ") + (value || "Choose time") + ", 24-hour clock"}
        onClick={show}
      >
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 6.5V12l3.5 2" strokeLinecap="round" />
        </svg>
        <span>{value || "Choose time"}</span>
        <span className="cp-time-format">24 h</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      <dialog
        ref={dialog}
        className="cp-clock"
        aria-labelledby={title}
        onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }); }}
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      >
        {open && (
          <div className="cp-clock-body">
            <h2 id={title}>Choose time</h2>
            <p>Bangkok time · 24-hour clock</p>
            <div className="cp-wheels">
              <Wheel label="Hour" count={24} value={hour} set={setHour} />
              <span aria-hidden="true">:</span>
              <Wheel label="Minute" count={60} value={minute} set={setMinute} />
            </div>
            <div className="cp-clock-actions">
              <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
              <button type="button" onClick={save}>Set time</button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
