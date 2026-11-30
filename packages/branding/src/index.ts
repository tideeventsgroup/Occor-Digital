/**
 * OCCUR white-label branding engine (server-safe, no DOM).
 * Port of the prototype's wl* engine in design/occur-shell.js.
 * Rule: OCCUR keeps its own default look; each organisation may replace colours,
 * logos, names, images, text and documents in its own environment. Layout never changes.
 */

export interface BrandColours {
  primary: string;
  secondary: string;
  accent: string;
  bg?: string;
  bgDark?: string;
}

export interface BrandConfig {
  /** Name shown in the product (top bar, sign-in, emails). */
  displayName: string;
  legalName?: string;
  colours: BrandColours;
  logo: { light?: string | null; dark?: string | null; mark?: string | null };
  login: { title?: string; message?: string; supportEmail?: string; poweredByOccur: boolean };
  app: {
    rail: "brand" | "dark" | "light";
    header: "white" | "brand";
    tiles: "module" | "brand";
    banner: { kind: "default" | "image" | "colour"; image?: string | null; overlay: number };
  };
  email: { fromName?: string; footer?: string };
  documents: { header: "band" | "left" | "centred"; footer?: string; marking?: string; watermark: boolean };
}

export const OCCUR_DEFAULT: BrandConfig = {
  displayName: "OCCUR",
  colours: { primary: "#32105C", secondary: "#7026C9", accent: "#8B5CF6", bg: "#F8F7FB", bgDark: "#121017" },
  logo: { light: null, dark: null, mark: null },
  login: { title: "Sign in to OCCUR", poweredByOccur: false },
  app: { rail: "brand", header: "white", tiles: "module", banner: { kind: "default", overlay: 30 } },
  email: {},
  documents: { header: "band", watermark: false, marking: "OFFICIAL" },
};

/* ---------- colour maths (WCAG 2.1) ---------- */
export const isHex = (h: unknown): h is string => typeof h === "string" && /^#[0-9a-f]{6}$/i.test(h);
const hx = (h: string): [number, number, number] => {
  let s = String(h || "#000").replace("#", "");
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  const n = parseInt(s, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (a: number[]) =>
  "#" + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
export const mix = (a: string, b: string, t: number) => {
  const A = hx(a), B = hx(b);
  return toHex(A.map((v, i) => v + (B[i]! - v) * t));
};
export const luminance = (h: string) => {
  const c = hx(h).map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
export const contrast = (a: string, b: string) => {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const W = "#FFFFFF", K = "#000000", INK = "#16131C";
/** Text colour for a background: white unless dark ink reads better. */
export const onColour = (h: string) => (contrast(h, W) >= 4.5 || contrast(h, W) >= contrast(h, INK) ? W : INK);
/** Push colour c towards `to` until it reaches `min` contrast on `bg`. */
export const ensure = (c: string, bg: string, min: number, to: string) => {
  let x = c;
  for (let i = 0; i < 14 && contrast(x, bg) < min; i++) x = mix(x, to, 0.14);
  return x;
};

/** Merge stored (possibly partial or hostile) JSON onto the default, keeping only valid values. */
export function normalise(input: unknown): BrandConfig {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const i = (input ?? {}) as any;
  const c = (i.colours ?? {}) as Partial<BrandColours>;
  const pick = (v: unknown, d: string | undefined) => (isHex(v) ? v.toUpperCase() : d);
  const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const url = (v: unknown) => (typeof v === "string" && /^(https:\/\/|data:image\/(png|svg\+xml|jpeg|webp);)/.test(v) ? v : null);
  const D = OCCUR_DEFAULT;
  return {
    displayName: str(i.displayName, 60)?.trim() || D.displayName,
    legalName: str(i.legalName),
    colours: {
      primary: pick(c.primary, D.colours.primary)!,
      secondary: pick(c.secondary, D.colours.secondary)!,
      accent: pick(c.accent, D.colours.accent)!,
      bg: pick(c.bg, D.colours.bg),
      bgDark: pick(c.bgDark, D.colours.bgDark),
    },
    logo: { light: url(i.logo?.light), dark: url(i.logo?.dark), mark: url(i.logo?.mark) },
    login: {
      title: str(i.login?.title, 80) ?? D.login.title,
      message: str(i.login?.message, 280),
      supportEmail: str(i.login?.supportEmail, 120),
      poweredByOccur: Boolean(i.login?.poweredByOccur),
    },
    app: {
      rail: ["brand", "dark", "light"].includes(i.app?.rail) ? i.app.rail : D.app.rail,
      header: i.app?.header === "brand" ? "brand" : "white",
      tiles: i.app?.tiles === "brand" ? "brand" : "module",
      banner: {
        kind: ["default", "image", "colour"].includes(i.app?.banner?.kind) ? i.app.banner.kind : "default",
        image: url(i.app?.banner?.image),
        overlay: Math.max(0, Math.min(80, Number(i.app?.banner?.overlay ?? 30) || 0)),
      },
    },
    email: { fromName: str(i.email?.fromName, 60), footer: str(i.email?.footer, 400) },
    documents: {
      header: ["band", "left", "centred"].includes(i.documents?.header) ? i.documents.header : "band",
      footer: str(i.documents?.footer, 300),
      marking: str(i.documents?.marking, 40) ?? "OFFICIAL",
      watermark: Boolean(i.documents?.watermark),
    },
  };
}

/** Design tokens for light and dark mode, with readable contrast guaranteed. */
export function tokens(cfg: BrandConfig) {
  const { primary: P, secondary: S, accent: A } = cfg.colours;
  const B = cfg.colours.bg ?? "#F8F7FB", BD = cfg.colours.bgDark ?? "#121017";
  const soft = mix(S, W, 0.88);
  // Dark accent: as light as possible while white text on it stays >= 4.6:1.
  let accD = S;
  for (let i = 0; i < 20 && contrast(accD, BD) < 3 && contrast(mix(accD, W, 0.06), W) >= 4.6; i++) accD = mix(accD, W, 0.06);
  const linkD = ensure(mix(A, W, 0.3), BD, 4.5, W);
  const light = {
    "--brand-900": P, "--brand-600": S, "--brand-500": A, "--brand-100": mix(S, W, 0.86),
    "--bg": B, "--accent": S, "--accent-fg": onColour(S), "--link": ensure(S, W, 4.5, K),
    "--accent-soft": soft, "--accent-soft-fg": ensure(P, soft, 4.5, K),
    "--hero": P, "--hero-fg": onColour(P), "--rail": P, "--rail-fg": onColour(P),
  };
  const dark = {
    "--bg": BD, "--accent": accD, "--accent-fg": onColour(accD), "--link": linkD,
    "--accent-soft": mix(S, BD, 0.74), "--accent-soft-fg": mix(A, W, 0.72),
    "--hero": accD, "--hero-fg": onColour(accD),
  };
  return { light, dark };
}

const decl = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(";");

/** CSS injected into <head> for the organisation. Values are validated hex only. */
export function brandCss(cfg: BrandConfig): string {
  const t = tokens(cfg);
  let css = `:root{${decl(t.light)}}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${decl(t.dark)}}}:root[data-theme="dark"]{${decl(t.dark)}}`;
  if (cfg.app.rail === "dark") css += `:root{--rail:#16131C;--rail-fg:#FFFFFF}`;
  if (cfg.app.rail === "light") css += `:root{--rail:${mix(cfg.colours.secondary, W, 0.9)};--rail-fg:${cfg.colours.primary}}`;
  return css;
}

/** Minimum checks before a branding draft can be published. */
export function publishProblems(cfg: BrandConfig): string[] {
  const p: string[] = [];
  if (!cfg.displayName.trim()) p.push("Add a display name.");
  if (contrast(cfg.colours.primary, W) < 3) p.push("The primary colour is too light for the top of the Launchpad and documents. Choose a darker primary colour.");
  return p;
}
