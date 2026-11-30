"use client";
import { useMemo, useState } from "react";
import { contrast, normalise, publishProblems, tokens, type BrandConfig } from "@occur/branding";
import { ActionForm, Submit } from "./forms";

type S = { error?: string; ok?: string } | undefined;

export function BrandingEditor({ initial, hasDraft, save }: { initial: BrandConfig; hasDraft: boolean; save: (s: S, f: FormData) => Promise<S> }) {
  const [c, setC] = useState<BrandConfig>(initial);
  const [mode, setMode] = useState<"light" | "dark">("light");
  const set = (fn: (x: BrandConfig) => void) => setC((prev) => { const n = structuredClone(prev); fn(n); return n; });
  const t = useMemo(() => tokens(normalise(c)), [c]);
  const problems = publishProblems(normalise(c));
  const ratio = contrast(t.light["--accent-fg"], t.light["--accent"]).toFixed(1);
  const pv = mode === "light"
    ? { "--pv-bg": c.colours.bg ?? "#F8F7FB", "--pv-head": c.app.header === "brand" ? c.colours.primary : "#FFFFFF", "--pv-head-fg": c.app.header === "brand" ? "#FFFFFF" : c.colours.primary, "--pv-rail": c.app.rail === "dark" ? "#16131C" : c.app.rail === "light" ? "#EFEAF8" : c.colours.primary, "--pv-hero": t.light["--hero"], "--pv-hero-fg": t.light["--hero-fg"], "--pv-acc": t.light["--accent"], "--pv-acc-fg": t.light["--accent-fg"], "--pv-tile": c.app.tiles === "brand" ? c.colours.secondary : "#E4572E" }
    : { "--pv-bg": c.colours.bgDark ?? "#121017", "--pv-head": "#1C1923", "--pv-head-fg": "#F3F0F8", "--pv-rail": "#1A1424", "--pv-hero": t.dark["--hero"], "--pv-hero-fg": t.dark["--hero-fg"], "--pv-acc": t.dark["--accent"], "--pv-acc-fg": t.dark["--accent-fg"], "--pv-tile": c.app.tiles === "brand" ? t.dark["--accent"] : "#E4572E" };

  const colour = (k: "primary" | "secondary" | "accent", label: string, hint: string) => (
    <label className="field"><span>{label}</span>
      <span className="row" style={{ flexWrap: "nowrap" }}>
        <input type="color" className="swatch" value={c.colours[k]} onChange={(e) => set((x) => { x.colours[k] = e.target.value.toUpperCase(); })} aria-label={`${label} colour picker`} />
        <input className="inp mono" value={c.colours[k]} onChange={(e) => set((x) => { x.colours[k] = e.target.value; })} maxLength={7} aria-label={`${label} hex value`} />
      </span>
      <small>{hint}</small>
    </label>
  );

  return (
    <ActionForm action={save} className="grid2">
      <input type="hidden" name="config" value={JSON.stringify(c)} />
      <div className="stack">
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Identity</h2>
          <label className="field"><span>Display name</span><input className="inp" value={c.displayName} maxLength={60} onChange={(e) => set((x) => { x.displayName = e.target.value; })} /><small>Shown in the top bar, sign-in page and emails.</small></label>
          <label className="field"><span>Logo (https address or uploaded image)</span><input className="inp" type="url" placeholder="https://…/logo.svg" value={c.logo.light ?? ""} onChange={(e) => set((x) => { x.logo.light = e.target.value || null; })} /><small>File upload arrives with the Documents storage pipeline.</small></label>
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Colours</h2>
          {colour("primary", "Primary", "Navigation rail, banner and documents.")}
          {colour("secondary", "Secondary", "Buttons, links and active states.")}
          {colour("accent", "Accent", "Highlights and charts.")}
          <p className={`notice${Number(ratio) >= 4.5 ? " ok" : " warn"}`} style={{ margin: 0 }}>Button text contrast {ratio}:1. Text colours are adjusted automatically so they stay readable in light and dark mode.</p>
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Launchpad and sign-in</h2>
          <label className="field"><span>Navigation rail</span>
            <select className="inp" value={c.app.rail} onChange={(e) => set((x) => { x.app.rail = e.target.value as BrandConfig["app"]["rail"]; })}>
              <option value="brand">Primary colour</option><option value="dark">Dark</option><option value="light">Light</option>
            </select></label>
          <label className="field"><span>Application tiles</span>
            <select className="inp" value={c.app.tiles} onChange={(e) => set((x) => { x.app.tiles = e.target.value as BrandConfig["app"]["tiles"]; })}>
              <option value="module">Each application keeps its own colour</option><option value="brand">All tiles use your brand colour</option>
            </select></label>
          <label className="field"><span>Sign-in page title</span><input className="inp" value={c.login.title ?? ""} maxLength={80} onChange={(e) => set((x) => { x.login.title = e.target.value; })} /></label>
          <label className="field"><span>Support email on the sign-in page</span><input className="inp" type="email" value={c.login.supportEmail ?? ""} onChange={(e) => set((x) => { x.login.supportEmail = e.target.value; })} /></label>
          <label className="row"><input type="checkbox" checked={c.login.poweredByOccur} onChange={(e) => set((x) => { x.login.poweredByOccur = e.target.checked; })} /> Show “Secured by OCCUR”</label>
        </section>
      </div>
      <div className="stack" style={{ position: "sticky", top: 84 }}>
        <section className="card stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Live preview</h2>
            <div className="tabs" style={{ margin: 0 }} role="group" aria-label="Preview mode">
              <button type="button" className="chip" aria-pressed={mode === "light"} onClick={() => setMode("light")}>Light</button>
              <button type="button" className="chip" aria-pressed={mode === "dark"} onClick={() => setMode("dark")}>Dark</button>
            </div>
          </div>
          <div className="pv" style={pv as React.CSSProperties} aria-label="Preview of the Launchpad with this branding" role="img">
            <div className="pv-bar">{c.logo.light ? <img src={c.logo.light} alt="" style={{ height: 22 }} /> : c.displayName || "OCCUR"}</div>
            <div className="pv-body">
              <div className="pv-rail" />
              <div className="pv-main">
                <div className="pv-hero">Good morning, Morag</div>
                <div className="pv-tiles"><span /><span /><span /><span /><span /><span /></div>
                <span className="pv-btn">New entry</span>
              </div>
            </div>
          </div>
          {problems.length > 0 && <p className="notice warn" style={{ margin: 0 }}>{problems.join(" ")}</p>}
          <div className="row">
            <Submit primary={false} name="intent" value="draft">Save draft</Submit>
            <Submit name="intent" value="publish">Publish</Submit>
          </div>
          {hasDraft && <p className="faint" style={{ margin: 0, fontSize: 12 }}>You are editing a saved draft.</p>}
        </section>
      </div>
    </ActionForm>
  );
}
