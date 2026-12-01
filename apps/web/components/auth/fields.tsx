"use client";
import { useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "@/lib/icon";

/** Text or password field with the design's leading icon and show/hide button. */
export function Field({ label, id, type = "text", value, onChange, icon = "mail", autoComplete, placeholder, aside, hint, required = true, minLength, name }: {
  label: string; id: string; type?: "text" | "email" | "password"; value: string; onChange: (v: string) => void; icon?: string;
  autoComplete?: string; placeholder?: string; aside?: ReactNode; hint?: ReactNode; required?: boolean; minLength?: number; name?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="af">
      <label htmlFor={id}>{label}{aside}</label>
      <div className="ifield">
        <Icon name={icon} size={20} />
        <input id={id} name={name ?? id} type={type === "password" && shown ? "text" : type} value={value} required={required} minLength={minLength}
          placeholder={placeholder} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} />
        {type === "password" && (
          <button type="button" className="eye" aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} onClick={() => setShown(!shown)}>
            <Icon name="eye" size={16} />
          </button>
        )}
      </div>
      {hint && <span className="hint" id={`${id}-hint`}>{hint}</span>}
    </div>
  );
}

/** Six boxes that advance as you type, accept a pasted code and call onComplete on the sixth digit. */
export function OtpBoxes({ value, onChange, onComplete, disabled, ok }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; ok?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");
  const set = (next: string) => {
    const v = next.replace(/\D/g, "").slice(0, 6);
    onChange(v);
    if (v.length === 6) onComplete?.(v);
  };
  const type = (i: number, raw: string) => {
    const d = raw.replace(/\D/g, "");
    if (!d) return;
    if (d.length > 1) { set(d); refs.current[Math.min(d.length, 5)]?.focus(); return; }
    set(value.slice(0, i) + d + value.slice(i + 1));
    refs.current[Math.min(i + 1, 5)]?.focus();
  };
  const key = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (value[i]) set(value.slice(0, i) + value.slice(i + 1));
      else if (i > 0) { set(value.slice(0, i - 1) + value.slice(i)); refs.current[i - 1]?.focus(); }
    } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === "ArrowRight" && i < 5) refs.current[i + 1]?.focus();
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => { e.preventDefault(); set(e.clipboardData.getData("text")); refs.current[5]?.focus(); };
  return (
    <div className={`otp2${ok ? " ok" : ""}`} role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} maxLength={6}
          aria-label={`Digit ${i + 1}`} value={d} disabled={disabled} className={d ? "filled" : ""} autoFocus={i === 0}
          onChange={(e) => type(i, e.target.value)} onKeyDown={(e) => key(i, e)} onPaste={paste} />
      ))}
    </div>
  );
}

/** Passwords need at least 15 characters (matches MIN_PASSWORD in lib/auth.ts). */
export const MIN_PW = 15;

/** Strength meter and rules from the design. Returns how many of the four rules pass. */
export function strength(pw: string) {
  const r = { len: pw.length >= MIN_PW, case: /[a-z]/.test(pw) && /[A-Z]/.test(pw), num: /\d/.test(pw), sym: /[^A-Za-z0-9]/.test(pw) };
  return { rules: r, score: Object.values(r).filter(Boolean).length };
}
export function PasswordMeter({ password }: { password: string }) {
  const { rules, score } = strength(password);
  const label = password ? ["Too weak", "Weak", "Fair", "Good", "Strong"][score] : "not set";
  return (
    <div>
      <div className="meter4" data-s={password ? score : 0} aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div className="rules" style={{ marginTop: 10 }}>
        <span className={rules.len ? "ok" : ""}>{MIN_PW} or more characters</span><span className={rules.case ? "ok" : ""}>Upper and lower case</span>
        <span className={rules.num ? "ok" : ""}>A number</span><span className={rules.sym ? "ok" : ""}>A symbol</span>
      </div>
      <p className="hint" aria-live="polite" style={{ marginTop: 6, fontSize: 12, color: "var(--ink-2)" }}>Strength: {label}</p>
    </div>
  );
}
