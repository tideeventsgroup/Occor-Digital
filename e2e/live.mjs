// End-to-end checks for live mode: Better Auth sign-up, sign-in, sessions, invitations and company isolation,
// against a real Postgres with every migration applied (scripts/live-db.sh) and no demo data.
// Run: DATABASE_URL=... BETTER_AUTH_SECRET=... BETTER_AUTH_URL=http://localhost:3101 pnpm --filter @occur/web start -p 3101, then BASE=http://localhost:3101 node e2e/live.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE ?? "http://localhost:3101";
let failures = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} - ${m}`); if (!c) failures++; };
const br = await chromium.launch();
const PW = "Correct-Horse-Battery-9";
const tag = Date.now().toString(36);

async function signUp(name, email, username, company) {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-up`);
  await p.fill("#reg-name", name); await p.fill("#reg-email", email); await p.click('button:has-text("Continue")');
  await p.fill("#reg-user", username); await p.fill("#reg-pw", PW); await p.fill("#reg-pw2", PW); await p.click('button:has-text("Continue")');
  await p.fill("#reg-co", company); await p.check("#reg-terms");
  await Promise.all([p.waitForURL(/\/o\//, { timeout: 20000 }), p.click('button:has-text("Create account")')]);
  return { p, ctx };
}
async function signIn(who, pw) {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`);
  await p.fill("#login-email", who); await p.fill("#login-pw", pw); await p.click('button:has-text("Sign in")');
  return { p, ctx };
}

// Signed-out people are turned away
{
  const ctx = await br.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}/o/anything`);
  ok(/\/sign-in/.test(p.url()), "signed-out visitor is sent to sign in");
  const r = await p.request.get(`${BASE}/o/anything/files/00000000-0000-4000-8000-000000000000`, { maxRedirects: 0 });
  ok([307, 308, 302, 404].includes(r.status()), "files are not served to signed-out visitors");
  await ctx.close();
}

// A new company founds an account
const A = await signUp("Ava Founder", `ava.${tag}@alpha.example`, `ava_${tag}`, `Alpha Guard ${tag}`);
const slugA = A.p.url().match(/\/o\/([^/?#]+)/)[1];
ok(slugA.startsWith("alpha-guard"), `sign-up founded the company (${slugA})`);
ok(await A.p.locator(".tile").count() > 0, "owner sees the Launchpad");
ok(await A.p.locator('.tile:has-text("Control Centre")').count() > 0, "owner has the Control Centre");

// Records are written through row level security
await A.p.goto(`${BASE}/o/${slugA}/apps/sites/sites/new`);
await A.p.fill("input[name=name]", "Harbour Gate");
await Promise.all([A.p.waitForURL((u) => /\/sites\/[0-9a-f-]{36}/.test(u.pathname), { timeout: 15000 }), A.p.click('button[type=submit]')]);
ok(await A.p.locator("text=Harbour Gate").count() > 0, "owner created a site");
await A.p.goto(`${BASE}/o/${slugA}/occurrence`);
ok(await A.p.locator("body").innerText().then((t) => !/Application error|Internal Server Error/.test(t)), "occurrence book page loads");

// An incident with a photo attached: the record, the file, the scan result and the download log all go through the database
await A.p.goto(`${BASE}/o/${slugA}/apps/incidents/incidents/new`);
await A.p.fill("input[name=title]", "Gate left open");
await A.p.selectOption("select[name=category]", "Other"); await A.p.selectOption("select[name=severity]", "Low");
await A.p.fill("input[name=occurred_at]", new Date().toISOString().slice(0, 16));
await A.p.fill("textarea[name=description]", "Found the harbour gate open at 06:10.");
await Promise.all([A.p.waitForURL((u) => /\/incidents\/[0-9a-f-]{36}/.test(u.pathname), { timeout: 15000 }), A.p.click('button[type=submit]')]);
ok(await A.p.locator("text=Gate left open").count() > 0, "owner filed an incident");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
await A.p.setInputFiles("input[type=file]", { name: "gate.png", mimeType: "image/png", buffer: PNG });
await A.p.click('button:has-text("Upload")');
await A.p.waitForSelector(".notice.ok");
await A.p.waitForSelector(".files .pill.ok", { timeout: 10000 }).catch(() => undefined);
ok(await A.p.locator(".files .pill.ok").count() === 1, "photo stored in Postgres and marked clean by the server");
const href = await A.p.locator(".files a").first().getAttribute("href");
const dl = await A.p.request.get(`${BASE}${href}`);
ok(dl.status() === 200 && dl.headers()["content-type"] === "image/png" && (await dl.body()).equals(PNG), "the stored file downloads byte for byte");
await A.p.goto(`${BASE}/o/${slugA}/control/audit`);
ok(await A.p.locator("text=attachments.downloaded").count() > 0, "the download is in the audit trail");

// Invite an officer by link (no email service in this run)
await A.p.goto(`${BASE}/o/${slugA}/control/users`);
await A.p.fill("input[name=email]", `omar.${tag}@alpha.example`);
await A.p.selectOption("select[name=role]", "officer");
await A.p.check("input[name=site_ids] >> nth=0");
await A.p.click('button:has-text("Send invitation")');
await A.p.waitForSelector(".notice.ok");
const link = await A.p.locator('a:has-text("Open invitation link")').first().getAttribute("href");
ok(!!link && link.startsWith("/invite/"), "invitation link created");

// The invited officer sets up their sign-in
{
  const ctx = await br.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}${link}`);
  ok(await p.locator("text=Alpha Guard").count() > 0, "invitation names the company");
  await p.fill("#inv-name", "Omar Officer"); await p.fill("#inv-user", `omar_${tag}`); await p.fill("#inv-pw", PW);
  await Promise.all([p.waitForURL(/\/o\//, { timeout: 20000 }), p.click('button:has-text("Accept and join")')]);
  ok(p.url().includes(`/o/${slugA}`), "officer joined the company");
  ok(await p.locator('.tile:has-text("Control Centre")').count() === 0, "officer has no Control Centre");
  const r = await p.goto(`${BASE}/o/${slugA}/control/users`);
  ok(r.status() === 404, "officer cannot open user management");
  await ctx.close();
  const again = await br.newContext(); const p2 = await again.newPage();
  const r2 = await p2.goto(`${BASE}${link}`);
  ok(await p2.locator("text=can't be used").count() > 0, "an invitation link works only once");
  await again.close();
}

// Sign-in: username, email, wrong password, sign-out
{
  const bad = await signIn(`ava_${tag}`, "not-the-password");
  await bad.p.waitForSelector(".err");
  ok(/sign-in/.test(bad.p.url()), "wrong password is refused");
  await bad.ctx.close();
  const u = await signIn(`omar_${tag}`, PW);
  await u.p.waitForURL(/\/o\//, { timeout: 15000 });
  ok(true, "officer signs in with a username");
  await u.p.click('button:has-text("Sign out")');
  await u.p.waitForURL(/\/sign-in/);
  const r = await u.p.goto(`${BASE}/o/${slugA}`);
  ok(/sign-in/.test(u.p.url()), "after signing out the company is closed");
  await u.ctx.close();
  const e = await signIn(`ava.${tag}@alpha.example`, PW);
  await e.p.waitForURL(/\/o\//, { timeout: 15000 });
  ok(true, "owner signs in with their email");
  await e.ctx.close();
}

// A second company cannot see the first
const B = await signUp("Ben Founder", `ben.${tag}@bravo.example`, `ben_${tag}`, `Bravo Security ${tag}`);
const slugB = B.p.url().match(/\/o\/([^/?#]+)/)[1];
ok(slugB !== slugA, "second company has its own address");
{
  const r = await B.p.goto(`${BASE}/o/${slugA}`);
  ok(r.status() === 404, "another company's workspace is a 404");
  const r2 = await B.p.goto(`${BASE}/o/${slugA}/control/users`);
  ok(r2.status() === 404, "another company's users are a 404");
  await B.p.goto(`${BASE}/o/${slugB}/apps/sites/sites`);
  ok(await B.p.locator("text=Harbour Gate").count() === 0, "another company's sites are not listed");
}

// Password reset page rejects a bad link
{
  const ctx = await br.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}/reset-password?token=nope`);
  await p.fill("#reset-pw", PW); await p.fill("#reset-pw2", PW); await p.click('button:has-text("Save new password")');
  await p.waitForSelector(".err");
  ok(true, "an invalid reset link is refused");
  await ctx.close();
}

await A.ctx.close(); await B.ctx.close(); await br.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL LIVE CHECKS PASSED");
process.exit(failures ? 1 : 0);
