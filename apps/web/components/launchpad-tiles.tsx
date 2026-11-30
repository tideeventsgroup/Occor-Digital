"use client";
import { useState } from "react";
import { Icon } from "@/lib/icon";

export interface TileData { key: string; name: string; line: string; icon: string; colour: string; category: string; href: string; soon: boolean }

export function LaunchpadTiles({ tiles, categories }: { tiles: TileData[]; categories: Record<string, string> }) {
  const [cat, setCat] = useState<string>("all");
  const present = Object.entries(categories).filter(([k]) => tiles.some((t) => t.category === k));
  const shown = cat === "all" ? tiles : tiles.filter((t) => t.category === cat);
  return (
    <>
      <div className="chips" role="group" aria-label="Filter applications">
        <button type="button" className="chip" aria-pressed={cat === "all"} onClick={() => setCat("all")}>All</button>
        {present.map(([k, n]) => (
          <button key={k} type="button" className="chip" aria-pressed={cat === k} onClick={() => setCat(k)}>{n}</button>
        ))}
      </div>
      <ul className="tiles" style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {shown.map((t) => (
          <li key={t.key}>
            <a className="tile" href={t.href} style={{ ["--c" as string]: t.colour }}>
              <span className="ic"><Icon name={t.icon} size={26} /></span>
              <span><b>{t.name}</b><br /><small>{t.line}</small></span>
              {t.soon && <span className="soon">Coming soon</span>}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
