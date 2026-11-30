import { describe, expect, it } from "vitest";
import { brandCss, contrast, normalise, OCCUR_DEFAULT, tokens } from "./index";

const ORGS = {
  occur: OCCUR_DEFAULT.colours,
  raven: { primary: "#2B0B3F", secondary: "#8E2FB5", accent: "#C77DFF", bg: "#FAF7FC", bgDark: "#130F18" },
  harbourline: { primary: "#0B1F3A", secondary: "#1E4D8C", accent: "#D4A72C", bg: "#F6F8FB", bgDark: "#0C1118" },
  ironclad: { primary: "#111111", secondary: "#C8102E", accent: "#E63946", bg: "#F7F7F7", bgDark: "#0E0E0F" },
  pale: { primary: "#FFE4F0", secondary: "#FFD1E8", accent: "#FFF0F7" },
};

describe("tokens()", () => {
  for (const [name, colours] of Object.entries(ORGS)) {
    it(`keeps text readable for ${name}`, () => {
      const cfg = normalise({ colours });
      const { light, dark } = tokens(cfg);
      expect(contrast(light["--accent-fg"], light["--accent"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light["--link"], "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark["--link"], cfg.colours.bgDark!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark["--accent-fg"], dark["--accent"])).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("normalise()", () => {
  it("drops invalid colours and unsafe URLs", () => {
    const cfg = normalise({ colours: { primary: "red;}body{display:none" }, logo: { light: "javascript:alert(1)" } });
    expect(cfg.colours.primary).toBe(OCCUR_DEFAULT.colours.primary);
    expect(cfg.logo.light).toBeNull();
    expect(brandCss(cfg)).not.toContain("display:none");
  });
});
