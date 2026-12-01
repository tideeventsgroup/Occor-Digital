/**
 * File upload rules: what can be attached, how big, and a malware check.
 * The file type is taken from its contents, never trusted from the browser.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB

export const ALLOWED_TYPES: Record<string, { label: string; ext: readonly string[] }> = {
  "image/jpeg": { label: "JPEG image", ext: ["jpg", "jpeg"] },
  "image/png": { label: "PNG image", ext: ["png"] },
  "image/webp": { label: "WebP image", ext: ["webp"] },
  "image/gif": { label: "GIF image", ext: ["gif"] },
  "application/pdf": { label: "PDF", ext: ["pdf"] },
  "video/mp4": { label: "MP4 video", ext: ["mp4", "m4v"] },
  "video/quicktime": { label: "QuickTime video", ext: ["mov"] },
  "text/plain": { label: "Text", ext: ["txt", "log"] },
  "text/csv": { label: "CSV", ext: ["csv"] },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { label: "Word document", ext: ["docx"] },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { label: "Excel workbook", ext: ["xlsx"] },
};

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** Content type from the first bytes of the file, or null if it is not an allowed type. */
export function sniffType(b: Uint8Array, name: string): string | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (ascii(b, 0, 4) === "GIF8") return "image/gif";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (ascii(b, 0, 5) === "%PDF-") return "application/pdf";
  if (ascii(b, 4, 8) === "ftyp") return ascii(b, 8, 10) === "qt" ? "video/quicktime" : "video/mp4";
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) {
    if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (ext === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return null;
  }
  // Text: no NUL bytes in the first 4 KB
  const head = b.subarray(0, 4096);
  if (["txt", "log", "csv"].includes(ext) && !head.includes(0)) return ext === "csv" ? "text/csv" : "text/plain";
  return null;
}

/** Safe file name for storage and download headers. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const c = base.normalize("NFKC").replace(/[^\w.\- ()]+/g, "_").replace(/^\.+/, "").slice(-120).trim();
  return c || "file";
}

export type UploadCheck = { ok: true; type: string; name: string } | { ok: false; error: string };

export function checkUpload(name: string, size: number, bytes: Uint8Array): UploadCheck {
  if (size <= 0) return { ok: false, error: "The file is empty." };
  if (size > MAX_UPLOAD_BYTES) return { ok: false, error: `Files can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` };
  const type = sniffType(bytes, name);
  if (!type) return { ok: false, error: "That type of file cannot be attached. Use a photo, PDF, video, text, Word or Excel file." };
  return { ok: true, type, name: cleanFileName(name) };
}

/** EICAR anti-malware test signature: proves the scanning path end to end without real malware. */
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export interface ScanResult { status: "clean" | "blocked" | "pending"; scanner: string; detail?: string }

/**
 * Built-in check only catches known test signatures. Production scanning is the remote scanner
 * (OCCUR_SCAN_URL, e.g. a ClamAV service), called by the web app; until it answers, a file stays "pending"
 * and cannot be downloaded.
 */
export function builtInScan(bytes: Uint8Array): ScanResult {
  const text = new TextDecoder("latin1").decode(bytes.subarray(0, 1 << 20));
  return text.includes(EICAR) ? { status: "blocked", scanner: "built-in", detail: "EICAR test signature" } : { status: "clean", scanner: "built-in" };
}
