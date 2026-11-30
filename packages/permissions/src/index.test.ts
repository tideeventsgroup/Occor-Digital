import { describe, expect, it } from "vitest";
import { can, rolesFromClerk, scopeFor, type Actor } from "./index";

const officer: Actor = { userId: "u1", roles: ["officer"], siteIds: ["s1"] };
const sup: Actor = { userId: "u2", roles: ["supervisor"], siteIds: ["s1"] };
const admin: Actor = { userId: "u3", roles: ["company_admin"], siteIds: [] };

describe("can()", () => {
  it("lets officers write entries only at assigned sites", () => {
    expect(can(officer, "occurrence.entry.create", { siteId: "s1" })).toBe(true);
    expect(can(officer, "occurrence.entry.create", { siteId: "s2" })).toBe(false);
  });
  it("limits officer amendments to their own entries", () => {
    expect(can(officer, "occurrence.entry.amend", { authorId: "u1" })).toBe(true);
    expect(can(officer, "occurrence.entry.amend", { authorId: "u9" })).toBe(false);
  });
  it("keeps branding and app access to admins", () => {
    expect(can(admin, "org.branding.manage")).toBe(true);
    expect(can(sup, "org.branding.manage")).toBe(false);
    expect(can(officer, "org.apps.manage")).toBe(false);
  });
  it("fails closed for suspended and missing actors", () => {
    expect(can({ ...admin, status: "suspended" }, "audit.read")).toBe(false);
    expect(can(null, "audit.read")).toBe(false);
  });
  it("reports the widest scope", () => {
    expect(scopeFor({ ...sup, roles: ["supervisor", "operations_manager"] }, "occurrence.read")).toBe("org");
  });
});

describe("rolesFromClerk()", () => {
  it("maps Clerk defaults and custom role keys", () => {
    expect(rolesFromClerk("org:admin")).toEqual(["company_admin"]);
    expect(rolesFromClerk("org:member")).toEqual(["officer"]);
    expect(rolesFromClerk("org:supervisor", ["investigator", "nonsense"])).toEqual(["supervisor", "investigator"]);
  });
});
