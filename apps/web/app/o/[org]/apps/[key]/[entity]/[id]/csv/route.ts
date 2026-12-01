import { NextResponse, type NextRequest } from "next/server";
import { can, entityByKey, permKey } from "@occur/permissions";
import { payCsv } from "@occur/ops";
import { payLines } from "@/lib/payroll";
import { repo, viewerFor } from "@/lib/session";

/** Payroll export for a pay run: one row per person, ready for Sage, Xero or BrightPay import mapping. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ org: string; key: string; entity: string; id: string }> }) {
  const { org, key, entity, id } = await params;
  if (key !== "payroll" || entity !== "pay_runs") return new NextResponse("Not found", { status: 404 });
  let v;
  try { v = await viewerFor(org); } catch { return new NextResponse("Not found", { status: 404 }); }
  if (!can(v.actor, permKey(entityByKey("pay_runs")!, "read"))) return new NextResponse("Not found", { status: 404 });
  const run = await (await repo()).getRecord(v.org.id, "pay_runs", id);
  if (!run) return new NextResponse("Not found", { status: 404 });
  const { lines, names } = await payLines(v.org.id, run);
  return new NextResponse(payCsv(lines, (e) => names.get(e) ?? e), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${run.reference ?? "pay-run"}.csv"`, "cache-control": "private, no-store" },
  });
}
