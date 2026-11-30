"use client";
import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type State = { error?: string; ok?: string } | undefined;

export function ActionForm({ action, children, className, resetOnOk }: { action: (s: State, f: FormData) => Promise<State>; children: ReactNode; className?: string; resetOnOk?: boolean }) {
  const [state, run] = useActionState(action, undefined);
  return (
    <form action={run} className={className ?? "stack"} key={resetOnOk && state?.ok ? state.ok : undefined}>
      {children}
      <div aria-live="polite">
        {state?.error && <p className="notice warn" role="alert" style={{ margin: 0 }}>{state.error}</p>}
        {state?.ok && <p className="notice ok" style={{ margin: 0 }}>{state.ok}</p>}
      </div>
    </form>
  );
}

export function Submit({ children, primary = true, name, value }: { children: ReactNode; primary?: boolean; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={`btn${primary ? " p" : ""}`} type="submit" disabled={pending} aria-busy={pending} name={name} value={value}>
      {pending ? "Saving…" : children}
    </button>
  );
}
