import { NextResponse, type NextRequest } from "next/server";
import { repo, viewerFor } from "@/lib/session";

/** Download an attached file. Only clean files the viewer can see; every download is logged (evidence access log). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  let v;
  try { v = await viewerFor(org); } catch { return new NextResponse("Not found", { status: 404 }); }
  const f = await (await repo()).openAttachment(v.org.id, id).catch(() => null);
  if (!f) return new NextResponse("Not found", { status: 404 });
  if (f.url) return NextResponse.redirect(f.url, 303);
  const inline = f.attachment.contentType.startsWith("image/") || f.attachment.contentType === "application/pdf";
  return new NextResponse(Buffer.from(f.bytes!), {
    headers: {
      "content-type": f.attachment.contentType,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${f.attachment.fileName.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
