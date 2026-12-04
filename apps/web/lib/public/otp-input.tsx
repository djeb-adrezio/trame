"use client";
import { useRef } from "react";

/** Saisie d'un code à 6 chiffres : avance automatique, collage, flèches, retour arrière. */
export function OtpInput({ value, onChange, onComplete, invalid, disabled, describedBy }: {
  value: string; onChange: (v: string) => void; onComplete?: (v: string) => void;
  invalid?: boolean; disabled?: boolean; describedBy?: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  function set(next: string) {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete?.(clean);
    return clean;
  }

  return (
    <div className="otp">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          className="input"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Chiffre ${i + 1} sur 6`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          autoFocus={i === 0}
          value={d}
          disabled={disabled}
          maxLength={6}
          style={invalid ? { borderColor: "var(--rouge)" } : undefined}
          onFocus={(e) => e.currentTarget.select()}
          onPaste={(e) => {
            e.preventDefault();
            const clean = set(e.clipboardData.getData("text"));
            refs.current[Math.min(5, clean.length)]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0) { refs.current[i - 1]?.focus(); set(value.slice(0, i - 1) + value.slice(i)); e.preventDefault(); }
            if (e.key === "ArrowLeft" && i > 0) { refs.current[i - 1]?.focus(); e.preventDefault(); }
            if (e.key === "ArrowRight" && i < 5) { refs.current[i + 1]?.focus(); e.preventDefault(); }
          }}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "");
            if (!v) { set(value.slice(0, i) + value.slice(i + 1)); return; }
            if (v.length > 1) { const clean = set(v); refs.current[Math.min(5, clean.length)]?.focus(); return; }
            const arr = digits.slice(); arr[i] = v;
            set(arr.join(""));
            if (i < 5) refs.current[i + 1]?.focus();
          }}
        />
      ))}
    </div>
  );
}
