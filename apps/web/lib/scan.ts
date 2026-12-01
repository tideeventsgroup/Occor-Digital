import "server-only";
import { builtInScan, type ScanResult } from "@occur/ops";

/**
 * Malware check before a file is stored. With OCCUR_SCAN_URL set (for example a ClamAV REST service),
 * the file is posted there and must come back clean. Without it, only the built-in test-signature check runs.
 * If the scanner cannot be reached the file is kept as "pending" and nobody can download it.
 */
export async function scanFile(bytes: Uint8Array): Promise<ScanResult> {
  const local = builtInScan(bytes);
  if (local.status === "blocked") return local;
  const url = process.env.OCCUR_SCAN_URL;
  if (!url) return local;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", ...(process.env.OCCUR_SCAN_TOKEN ? { authorization: `Bearer ${process.env.OCCUR_SCAN_TOKEN}` } : {}) },
      body: Buffer.from(bytes),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await res.json()) as { clean?: boolean; signature?: string };
    if (!res.ok || typeof j.clean !== "boolean") return { status: "pending", scanner: "remote (no answer)" };
    return j.clean ? { status: "clean", scanner: "remote" } : { status: "blocked", scanner: "remote", detail: j.signature };
  } catch {
    return { status: "pending", scanner: "remote (unreachable)" };
  }
}
