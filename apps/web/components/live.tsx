"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/** Keeps the page up to date: refreshes when anything in the organisation changes. Pauses while typing. */
export function Live({ org }: { org: string }) {
  const router = useRouter();
  const [on, setOn] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    const es = new EventSource(`/o/${org}/live`);
    let t: ReturnType<typeof setTimeout> | undefined;
    const busy = () => {
      const a = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
      return !!a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !["button", "submit", "checkbox", "radio"].includes(a.type)) || a.tagName === "SELECT") && !!(a as HTMLInputElement).value;
    };
    const refresh = () => {
      if (busy()) { pending.current = true; return; }
      pending.current = false;
      router.refresh();
    };
    es.addEventListener("ready", () => setOn(true));
    es.addEventListener("change", () => { clearTimeout(t); t = setTimeout(refresh, 300); });
    es.onerror = () => setOn(false);
    const onBlur = () => { if (pending.current) setTimeout(refresh, 200); };
    document.addEventListener("focusout", onBlur);
    return () => { es.close(); clearTimeout(t); document.removeEventListener("focusout", onBlur); };
  }, [org, router]);
  return <span className={`live${on ? "" : " off"}`} title={on ? "This page updates by itself" : "Reconnecting"}>{on ? "Live" : "Offline"}</span>;
}
