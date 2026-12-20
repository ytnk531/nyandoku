import { useEffect, useRef, useState } from "react";
import { REASONS } from "../feedback/reasons.ts";
import type { RatingValue } from "../storage.ts";

type RatingBarProps = {
  value: RatingValue | null;
  reasons: string[];
  text: string;
  onRate: (rating: RatingValue) => void;
  onReasons: (reasons: string[]) => void;
  onText: (text: string) => void;
};

const CHOICES: { id: RatingValue; label: string; testId: string }[] = [
  { id: "good", label: "GOOD", testId: "rate-good" },
  { id: "ok", label: "ふつう", testId: "rate-ok" },
  { id: "bad", label: "BAD", testId: "rate-bad" },
];

export function RatingBar({ value, reasons, text, onRate, onReasons, onText }: RatingBarProps) {
  const [draftReasons, setDraftReasons] = useState(reasons);
  const [draftText, setDraftText] = useState(text);
  const [source, setSource] = useState({ reasons, text });
  const [textOpen, setTextOpen] = useState(text.length > 0);
  const timer = useRef<number | null>(null);
  const pending = useRef({ reasons, text });
  if (reasons !== source.reasons || text !== source.text) {
    setSource({ reasons, text });
    setDraftReasons(reasons);
    setDraftText(text);
    pending.current = { reasons, text };
  }

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  function queue(nextReasons: string[], nextText: string) {
    pending.current = { reasons: nextReasons, text: nextText };
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      onReasons(pending.current.reasons);
      onText(pending.current.text);
    }, 350);
  }

  function flushNow(nextReasons: string[], nextText: string) {
    pending.current = { reasons: nextReasons, text: nextText };
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    onReasons(nextReasons);
    onText(nextText);
  }

  function toggle(id: string) {
    const base = pending.current.reasons;
    const next = base.includes(id) ? base.filter((reason) => reason !== id) : [...base, id];
    setDraftReasons(next);
    queue(next, pending.current.text);
  }

  return (
    <div data-testid="rating-row" className="w-full">
      <p className="text-center text-[13px] font-black text-[#3d302c]">この問題どうだった？</p>
      <div className="mt-1.5 flex items-center gap-2">
        {CHOICES.map((choice) => (
          <button
            key={choice.id}
            type="button"
            data-testid={choice.testId}
            aria-pressed={value === choice.id}
            className={`h-11 min-w-0 flex-1 rounded-full text-sm font-black ${value === choice.id ? "bg-[#3d302c] text-white" : "bg-white text-[#3d302c] ring-1 ring-[#e7dacf]"}`}
            onClick={() => onRate(choice.id)}
          >
            {choice.label}
          </button>
        ))}
      </div>
      {value ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
          {REASONS[value].map((reason) => (
            <button
              key={reason.id}
              type="button"
              data-testid={`reason-${reason.id}`}
              aria-pressed={draftReasons.includes(reason.id)}
              className={`h-9 rounded-full px-3 text-xs font-black ${draftReasons.includes(reason.id) ? "bg-[#e5f6ea] text-[#1f7a52]" : "bg-white text-[#7a635c] ring-1 ring-[#e7dacf]"}`}
              onClick={() => toggle(reason.id)}
            >
              {reason.label}
            </button>
          ))}
          <button type="button" data-testid="rate-text-toggle" aria-expanded={textOpen} className="h-9 px-1 text-xs font-black text-[#7a635c] underline" onClick={() => setTextOpen((open) => !open)}>
            ひとこと書く
          </button>
        </div>
      ) : null}
      {value && textOpen ? (
        <input
          data-testid="rate-text"
          aria-label="ひとこと（任意）"
          value={draftText}
          maxLength={200}
          placeholder="任意です"
          className="mt-2 h-10 w-full rounded-full bg-white px-4 text-sm font-bold text-[#3d302c] ring-1 ring-[#e7dacf] outline-none focus:ring-2 focus:ring-[#8d5e4a]"
          onChange={(event) => {
            const next = event.target.value.slice(0, 200);
            setDraftText(next);
            queue(pending.current.reasons, next);
          }}
          onBlur={(event) => flushNow(pending.current.reasons, event.target.value.slice(0, 200))}
        />
      ) : null}
    </div>
  );
}
