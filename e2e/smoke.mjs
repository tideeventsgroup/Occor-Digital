// End-to-end smoke test in demo mode. Run: BASE=http://localhost:3100 node e2e/smoke.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // uses the globally installed Playwright
const BASE = process.env.BASE ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS;
let failures = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} - ${m}`); if (!c) failures++; };

const br = await chromium.launch();
async function as(user, vp = { width: 1440, height: 900 }) {
  const ctx = await br.newContext({ viewport: vp });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`);
  await p.check(`input[value="${user}"]`);
  await Promise.all([p.waitForURL(/\/o\//), p.click("button[type=submit]")]);
  return { p, ctx };
}
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); };

// Officer: limited Launchpad, writes an entry, cannot see Control Centre.
{
  const { p, ctx } = await as("user_aisha");
  ok(/\/o\/northgate$/.test(p.url()), "officer lands on their Launchpad");
  const tiles = await p.locator(".tile").count();
  ok(tiles > 0 && tiles < 21, `officer sees only permitted applications (${tiles})`);
  ok(!(await p.locator('.tile:has-text("Control Centre")').count()), "officer has no Control Centre tile");
  await shot(p, "officer-launchpad");
  await p.goto(`${BASE}/o/northgate/occurrence`);
  const before = await p.locator(".entry").count();
  await p.selectOption("select[name=category]", "alarm");
  await p.fill("textarea[name=body]", "Intruder alarm zone 4 activated. Checked, no sign of entry. Keyholder informed.");
  await p.click('button:has-text("Save entry")');
  await p.waitForSelector(".notice.ok");
  ok((await p.locator(".entry").count()) === before + 1, "officer entry saved and listed");
  ok((await p.locator(".notice.ok").innerText()).includes("locked"), "entry is numbered and locked");
  await shot(p, "officer-occurrence");
  await p.click(".entry >> nth=0");
  await p.fill("input[name=reason]", "Wrong zone");
  await p.fill("textarea[name=body]", "Intruder alarm zone 5 activated. Checked, no sign of entry. Keyholder informed.");
  await p.click('button:has-text("Add amendment")');
  await p.waitForSelector(".notice.ok");
  ok(await p.locator("text=Original entry, as first saved").count() === 1, "amendment shown beside the original");
  ok(!(await p.locator('button:has-text("Mark as reviewed")').count()), "officer cannot review");
  const r = await p.goto(`${BASE}/o/northgate/control/branding`);
  ok(r.status() === 404, "officer gets 404 on Control Centre branding");
  const r2 = await p.goto(`${BASE}/o/northgate/occurrence?book=book_hpo`);
  ok(!(await p.locator("text=Ross Gallagher").count()), "officer cannot read another site's book");
  await ctx.close();
}

// Supervisor reviews; verify chain.
{
  const { p, ctx } = await as("user_callum");
  await p.goto(`${BASE}/o/northgate/occurrence`);
  await p.click(".entry >> nth=0");
  await p.click('button:has-text("Mark as reviewed")');
  await p.waitForSelector(".pill.ok:has-text('Reviewed')");
  ok(true, "supervisor reviewed an entry");
  await p.goto(`${BASE}/o/northgate/occurrence`);
  await p.click('button:has-text("Verify book")');
  await p.waitForSelector(".notice");
  ok((await p.locator(".notice").first().innerText()).startsWith("Verified"), "hash chain verifies after writes");
  await ctx.close();
}

// Admin: branding draft + publish, app access, audit; other org isolation.
{
  const { p, ctx } = await as("user_morag");
  ok(await p.locator('.tile:has-text("Control Centre")').count() === 1, "admin sees Control Centre");
  await shot(p, "admin-launchpad");
  await p.goto(`${BASE}/o/northgate/control/branding`);
  await p.fill('input[aria-label="Primary hex value"]', "#0B1F3A");
  await p.fill('input[aria-label="Secondary hex value"]', "#1E4D8C");
  await p.click('button:has-text("Publish")');
  await p.waitForSelector('[role=status].notice.ok');
  ok((await p.locator('[role=status].notice.ok').innerText()).includes("version 2"), "admin published branding version 2");
  await shot(p, "admin-branding");
  await p.goto(`${BASE}/o/northgate`);
  const rail = await p.locator(".rail").evaluate((e) => getComputedStyle(e).backgroundColor);
  ok(rail === "rgb(11, 31, 58)", `new branding applied to the rail (${rail})`);
  await p.goto(`${BASE}/o/northgate/control/access`);
  await p.click('button[aria-label="Payroll for Supervisor: off"]');
  await p.waitForSelector('button[aria-label="Payroll for Supervisor: on"]');
  ok(true, "admin turned Payroll on for supervisors");
  await shot(p, "admin-access");
  await p.goto(`${BASE}/o/northgate/control/audit`);
  const rows = await p.locator("tbody tr").count();
  ok(rows >= 5, `audit log lists events (${rows})`);
  await shot(p, "admin-audit");
  const r = await p.goto(`${BASE}/o/raven`);
  ok(r.status() === 404, "Northgate admin cannot open Raven Security");
  await ctx.close();
}
{
  const { p, ctx } = await as("user_callum");
  ok(await p.locator('.tile:has-text("Payroll")').count() === 1, "supervisor now sees Payroll after the access change");
  await ctx.close();
}
{
  const { p, ctx } = await as("user_dana", { width: 390, height: 844 });
  const rail = await p.locator(".rail").evaluate((e) => getComputedStyle(e).backgroundColor);
  ok(rail === "rgb(43, 11, 63)", `Raven keeps its own branding (${rail})`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on phone");
  await shot(p, "raven-phone");
  const r = await p.goto(`${BASE}/o/northgate/occurrence`);
  ok(r.status() === 404, "Raven admin cannot open Northgate's occurrence book");
  await ctx.close();
}

// Modules (v0.2): officer reports an incident and clocks in; scope and isolation hold.
{
  const { p, ctx } = await as("user_aisha");
  await p.goto(`${BASE}/o/northgate/apps/incidents/incidents/new`);
  ok(await p.locator("select[name=site_id] option").count() === 1, "officer can only report at their own site");
  await p.fill("input[name=title]", "Aggressive customer at the food court");
  await p.selectOption("select[name=category]", "Violence or threats");
  await p.selectOption("select[name=severity]", "Medium");
  await p.fill("textarea[name=description]", "Customer shouting at staff. Calmed down and left after advice.");
  await Promise.all([p.waitForURL(/saved=1/), p.click('button:has-text("Save incident")')]);
  ok(/INC-\d{4}-\d{4}/.test(await p.locator("[role=status]").innerText()), "incident saved with an INC reference");
  ok(!(await p.locator('h2:has-text("Change status")').count()), "officer cannot change the incident status");
  await shot(p, "officer-incident");
  await p.goto(`${BASE}/o/northgate/apps/incidents/incidents`);
  const mine = await p.locator("tbody").innerText();
  ok(mine.includes("Aggressive customer") && !mine.includes("Fire exit 3") && !mine.includes("car park barrier"), "officer only sees incidents they reported");
  await p.goto(`${BASE}/o/northgate/apps/attendance`);
  await p.click('button:has-text("Clock in now")');
  await p.waitForSelector('h2:has-text("You are on duty")');
  ok(true, "officer clocked in");
  await p.click('button:has-text("Clock out")');
  await p.waitForSelector('text=sent for approval');
  ok(true, "officer clocked out and the time went for approval");
  for (const path of ["finance/invoices", "payroll/pay_runs", "clients/clients"]) {
    const r = await p.goto(`${BASE}/o/northgate/apps/${path}`);
    ok(r.status() === 404, `officer gets 404 on ${path}`);
  }
  await p.goto(`${BASE}/o/northgate/apps/connect`);
  await p.fill("textarea[name=body]", "On my way to the loading bay now.");
  await p.click('button:has-text("Send")');
  await p.waitForSelector('.msgs li.me:has-text("loading bay now")');
  ok(true, "officer posted in Connect");
  await ctx.close();
}
{
  const { p, ctx } = await as("user_morag");
  await p.goto(`${BASE}/o/northgate/apps/incidents/incidents?q=Aggressive`);
  await p.click("table.t td a");
  ok(await p.locator('section[aria-labelledby="s-h"] button').count() === 1, "only the allowed next status is offered");
  await Promise.all([p.waitForURL(/moved=under_review/), p.click('button:has-text("Under review")')]);
  ok((await p.locator(".pill.brand").first().innerText()) === "Under review", "admin moved the incident to under review");
  await p.goto(`${BASE}/o/northgate/apps/clients/clients/cli_msq`);
  ok(await p.locator('section[aria-label="Contracts"] li').count() >= 1, "client record lists its contracts");
  await p.goto(`${BASE}/o/northgate/apps/contracts/contracts/new?client_id=cli_msq`);
  await p.fill("input[name=title]", "Bad dates test");
  await p.fill("input[name=start_date]", "2026-12-10");
  await p.fill("input[name=end_date]", "2026-12-01");
  await p.click('button:has-text("Save contract")');
  await p.waitForSelector(".notice.warn");
  ok((await p.locator(".notice.warn").innerText()).includes("end date"), "server rejects an end date before the start");
  const csv = await p.request.get(`${BASE}/o/northgate/apps/incidents/incidents/export`);
  const text = await csv.text();
  ok(csv.headers()["content-type"].startsWith("text/csv") && text.includes("Aggressive customer"), "incidents export to CSV");
  await p.goto(`${BASE}/o/northgate/apps/analytics`);
  ok(await p.locator(".stat").count() >= 5, "analytics shows figures");
  await p.goto(`${BASE}/o/northgate/apps/operations`);
  ok(await p.locator('section[aria-label="On duty now"]').count() === 1, "operations live board renders");
  await shot(p, "admin-board");
  await p.goto(`${BASE}/o/northgate/control/audit`);
  ok(await p.locator('td:has-text("Incident status changed")').count() >= 1, "status change is in the audit log");
  await ctx.close();
}
{
  const { p, ctx } = await as("user_dana");
  const r = await p.goto(`${BASE}/o/northgate/apps/clients/clients/cli_msq`);
  ok(r.status() === 404, "Raven admin cannot open a Northgate client record");
  await p.goto(`${BASE}/o/raven/apps/incidents/incidents`);
  ok(await p.locator("tbody tr").count() === 1, "Raven sees only its own incident");
  await ctx.close();
}
await br.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL E2E CHECKS PASSED");
process.exit(failures ? 1 : 0);
