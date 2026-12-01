"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/lib/icon";

const FEED: [string, string, string][] = [
  ["Patrol activity", "External patrol complete. Fire exits 1 to 6 secure.", "Merchant Square"],
  ["Visitor activity", "Contractor signed in, pass V-221 issued.", "Harbour Point"],
  ["Security checks", "Fire panel normal. Sprinkler valve sealed.", "Eastfield"],
  ["Shift handover", "Night to day handover acknowledged.", "Kelvin Court"],
  ["Maintenance", "Water leak under sink, FM informed.", "Harbour Point"],
  ["Police attendance", "Officers attended, ref PS-0412.", "Merchant Square"],
];
type Item = { n: number; i: number; fresh: boolean };
const entry = (n: number) => {
  const mins = (n - 1040) * 4;
  return `${String(12 + (Math.floor(mins / 60) % 10)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};

/** The animated occurrence book panel from the OCCUR sign-in design. Sample entries only; no real data. */
export function LiveFeed() {
  const [items, setItems] = useState<Item[]>([
    { n: 1046, i: 2, fresh: false }, { n: 1045, i: 1, fresh: false }, { n: 1044, i: 0, fresh: false },
  ]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let k = 3, n = 1047;
    const t = setInterval(() => {
      setItems((cur) => [{ n: n++, i: k++ % FEED.length, fresh: true }, ...cur.map((c) => ({ ...c, fresh: false }))].slice(0, 3));
    }, 2800);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="feed" aria-hidden="true">
      <div className="feed-h"><span>Main entrance book</span><span className="live"><i></i>Live</span></div>
      <div className="feed-list">
        {items.map((it) => {
          const f = FEED[it.i]!;
          return (
            <div key={it.n} className={`fe${it.fresh ? " in" : ""}`}>
              <span className="lk"><Icon name="check" size={12} /></span>
              <div className="bx"><div className="top"><span>#{it.n} · {entry(it.n)}</span><span>{f[2]}</span></div><b>{f[0]}</b><p>{f[1]}</p></div>
            </div>
          );
        })}
      </div>
      <div className="feed-f"><Icon name="shield" size={16} /><span>Chain verified, <span className="tnum">{(items[0]!.n).toLocaleString("en-GB")}</span> entries, no breaks</span></div>
    </div>
  );
}
