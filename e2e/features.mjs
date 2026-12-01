// End-to-end checks for v0.3 features in demo mode: files, rota, pay, invoices, invitations,
// client portal, investigator access, alerts and live updates.
// Run against a freshly started server: BASE=http://localhost:3100 node e2e/features.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE ?? "http://localhost:3100";
let failures = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} - ${m}`); if (!c) failures++; };
const br = await chromium.launch();
async function as(user) {
  const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`);
  await p.check(`input[value="${user}"]`);
  await Promise.all([p.waitForURL(/\/o\//), p.click("button[type=submit]")]);
  return { p, ctx };
}
const ymd = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

// Investigator: case scope
{
  const { p, ctx } = await as("user_ines");
  await p.goto(`${BASE}/o/northgate/apps/investigations/cases`);
  ok(await p.locator("text=Repeat thefts at the pharmacy").count() > 0, "investigator sees the assigned case");
  ok(await p.locator("text=Complaint about officer conduct").count() === 0, "investigator does not see an unassigned case");
  const r = await p.goto(`${BASE}/o/northgate/apps/investigations/cases/case_complaint`);
  ok(r.status() === 404, "unassigned case is a 404 for the investigator");
  await p.goto(`${BASE}/o/northgate/apps/incidents/incidents`);
  const rows = await p.locator("tbody tr").count();
  ok(rows === 1 && (await p.locator("text=Shoplifting at the pharmacy").count()) > 0, `investigator sees only the incident linked to their case (${rows})`);
  await ctx.close();
}
{
  const { p, ctx } = await as("user_morag");
  await p.goto(`${BASE}/o/northgate/apps/investigations/cases/case_complaint`);
  await p.locator("li", { hasText: "Ines Murray" }).locator('button:has-text("Assign")').click();
  await p.waitForSelector("text=Assigned");
  ok(true, "admin assigned the investigator to a second case");
  await ctx.close();
  const { p: p2, ctx: c2 } = await as("user_ines");
  const r = await p2.goto(`${BASE}/o/northgate/apps/investigations/cases/case_complaint`);
  ok(r.status() === 200, "investigator can open the case once assigned");
  await c2.close();
}

// Files: officer attaches a photo to their incident; malware and wrong types refused; download logged.
{
  const { p, ctx } = await as("user_aisha");
  await p.goto(`${BASE}/o/northgate/apps/incidents/incidents`);
  await p.click("text=Shoplifting at the pharmacy");
  await p.setInputFiles("input[type=file]", { name: "north-exit.png", mimeType: "image/png", buffer: PNG });
  await p.click('button:has-text("Upload")');
  await p.waitForSelector(".notice.ok");
  ok(await p.locator(".files >> text=north-exit.png").count() === 1, "officer attached a photo to an incident");
  ok(await p.locator(".files .pill.ok").count() === 1, "photo passed the malware check");
  const href = await p.locator(".files a").first().getAttribute("href");
  const dl = await p.request.get(`${BASE}${href}`);
  ok(dl.status() === 200 && dl.headers()["content-type"] === "image/png", "attached file downloads with its checked type");
  await p.setInputFiles("input[type=file]", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from(EICAR) });
  await p.click('button:has-text("Upload")');
  await p.waitForSelector(".notice.warn");
  ok((await p.locator(".notice.warn").innerText()).includes("malware"), "malware test file blocked");
  await p.setInputFiles("input[type=file]", { name: "tool.exe", mimeType: "application/octet-stream", buffer: Buffer.from([0x4d, 0x5a, 0x90, 0]) });
  await p.click('button:has-text("Upload")');
  await p.waitForSelector(".notice.warn:has-text('cannot be attached')");
  ok(true, "program files refused");
  await ctx.close();
}
// Rota grid, conflicts and publishing (supervisor)
{
  const { p, ctx } = await as("user_callum");
  await p.goto(`${BASE}/o/northgate/apps/scheduling`);
  ok(await p.locator("table.rota").count() === 1, "week rota grid shows");
  ok(await p.locator(".shift.warn, .shift.danger").count() > 0, "rota flags a shift with too little rest");
  await p.goto(`${BASE}/o/northgate/apps/scheduling?week=${ymd(7)}`);
  ok(await p.locator("table.rota").count() === 1, "next week opens");
  await p.goto(`${BASE}/o/northgate/apps/scheduling`);
  const pub = p.locator('button:has-text("Publish")');
  if (await pub.count()) {
    await pub.click();
    await p.waitForSelector(".notice.ok:has-text('Published')");
    ok(true, "supervisor published the week's drafts");
  } else ok(true, "no drafts to publish this week");
  // Double booking is refused: Aisha already works 06:00-18:00 today at Merchant Square.
  await p.goto(`${BASE}/o/northgate/apps/scheduling/shifts/new`);
  await p.fill("input[name=post]", "Main entrance");
  const emp = await p.locator("select[name=employee_id] option", { hasText: "Aisha Khan" }).getAttribute("value");
  await p.selectOption("select[name=employee_id]", emp);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  await p.fill("input[name=starts_at]", `${today}T10:00`);
  await p.fill("input[name=ends_at]", `${today}T14:00`);
  await p.click('button:has-text("Save shift")');
  await p.waitForSelector(".notice.warn");
  ok((await p.locator(".notice.warn").innerText()).includes("already booked"), "double booking refused");
  await ctx.close();
}

// Payroll and finance (admin)
{
  const { p, ctx } = await as("user_morag");
  await p.goto(`${BASE}/o/northgate/apps/payroll/pay_runs?status=draft`);
  await p.locator("tbody tr a").first().click();
  ok(await p.locator("text=Pay calculation").count() === 1, "pay run shows the calculation");
  await p.click('button:has-text("Calculate and save totals")');
  await p.waitForSelector(".notice.ok:has-text('Calculated')");
  const msg = await p.locator(".notice.ok").innerText();
  ok(/£[1-9][\d,]*\.\d\d/.test(msg), `pay calculated from approved hours (${msg.split(":").pop().trim()})`);
  const href = await p.locator('a:has-text("Download payroll file")').getAttribute("href");
  const csv = await p.request.get(`${BASE}${href}`);
  const body = await csv.text();
  ok(csv.status() === 200 && body.startsWith("Employee,Hours") && body.includes("Aisha Khan"), "payroll CSV export");

  await p.goto(`${BASE}/o/northgate/apps/contracts/contracts`);
  await p.click("text=Merchant Square guarding");
  await p.fill("input[name=period_start]", ymd(-30));
  await p.fill("input[name=period_end]", ymd(0));
  await Promise.all([p.waitForURL(/\/finance\/invoices\//), p.click('button:has-text("Create draft invoice")')]);
  ok(await p.locator("text=Saved as INV-").count() === 1, "draft invoice created from delivered hours");
  ok(await p.locator("dt:text-is('VAT') + dd").innerText().then((t) => t.startsWith("£")), "invoice includes VAT");

  // Alerts
  await p.goto(`${BASE}/o/northgate/alerts`);
  ok(await p.locator("text=Licence expired: Jamie Lindsay").count() === 1, "admin alerted to an expired licence");
  ok(await p.locator("text=Time to approve").count() > 0, "admin alerted to time waiting for approval");

  // Invitations
  await p.goto(`${BASE}/o/northgate/control/users`);
  await p.fill("input[name=email]", "new.officer@northgate.example");
  await p.selectOption("select[name=role]", "officer");
  await p.check(`input[name=site_ids] >> nth=0`);
  await p.click('button:has-text("Send invitation")');
  await p.waitForSelector(".notice.ok");
  const link = await p.locator('a:has-text("Open invitation link")').first().getAttribute("href");
  ok(!!link, "invitation created with a link");
  await p.goto(`${BASE}/o/northgate/apps/workforce/employees`);
  await p.click("text=Jamie Lindsay");
  await p.click('button:has-text("Send invitation")');
  await p.waitForSelector("text=Their account links here when they accept");
  const jamieLink = await p.locator('a:has-text("Open the invitation link")').getAttribute("href");
  const jamieUrl = p.url();
  await ctx.close();

  const ctx2 = await br.newContext();
  const p2 = await ctx2.newPage();
  await p2.goto(`${BASE}${link}`);
  await Promise.all([p2.waitForURL(/\/o\/northgate$/), p2.click('button:has-text("Accept invitation")')]);
  ok(await p2.locator(".tile").count() > 0, "invited person joined and sees their Launchpad");
  await p2.goto(`${BASE}${jamieLink}`);
  await Promise.all([p2.waitForURL(/\/o\/northgate$/), p2.click('button:has-text("Accept invitation")')]);
  ok(await p2.locator("text=Good").count() > 0 && (await p2.locator(".who b").innerText()) === "Jamie Lindsay", "invited employee signs in as themselves");
  await ctx2.close();
  const { p: p3, ctx: c3 } = await as("user_morag");
  await p3.goto(jamieUrl);
  ok(await p3.locator("text=Linked. This person can sign in").count() === 1, "employee record linked to the new account");
  await c3.close();
}

// Client portal
{
  const { p, ctx } = await as("user_lorna");
  await p.waitForURL(/\/portal$/, { timeout: 10000 }).catch(() => undefined);
  await p.waitForLoadState("networkidle").catch(() => undefined);
  ok(/\/portal$/.test(p.url()), "client user lands on the portal");
  ok(await p.locator("h1:has-text('Merchant Square Management')").count() === 1, "portal shows their company");
  ok(await p.locator("text=Theft at the pharmacy, items recovered").count() === 1, "client sees the client summary");
  ok(await p.locator("text=Male left the pharmacy").count() === 0, "client never sees the officer's full report");
  ok(await p.locator("text=Harbour Point").count() === 0, "client sees nothing from another client's site");
  await p.fill("input[name=subject]", "Christmas cover");
  await p.fill("textarea[name=body]", "Please add a second officer on 24 December.");
  await p.click('button:has-text("Send")');
  await p.waitForSelector(".notice.ok:has-text('ENQ-')");
  ok(true, "client raised an enquiry");
  const r = await p.goto(`${BASE}/o/northgate/apps/incidents/incidents`);
  ok(r.status() === 404, "client cannot open the incidents module");
  await ctx.close();
}

// Live updates: a supervisor's Connect screen shows a new message without reloading.
{
  const a = await as("user_callum");
  await a.p.goto(`${BASE}/o/northgate/apps/connect?channel=ch_msq`);
  await a.p.waitForSelector(".live:not(.off)", { timeout: 10000 });
  ok(true, "live connection open");
  const b = await as("user_aisha");
  await b.p.goto(`${BASE}/o/northgate/apps/connect?channel=ch_msq`);
  await b.p.fill("textarea[name=body]", "Live update check from the loading bay.");
  await b.p.click('button:has-text("Send")');
  await b.p.waitForSelector(".notice.ok");
  try {
    await a.p.waitForSelector("text=Live update check from the loading bay.", { timeout: 10000 });
    ok(true, "message appeared for the supervisor without a reload");
  } catch { ok(false, "message appeared for the supervisor without a reload"); }
  await a.ctx.close(); await b.ctx.close();
}

await br.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL FEATURE CHECKS PASSED");
process.exit(failures ? 1 : 0);
