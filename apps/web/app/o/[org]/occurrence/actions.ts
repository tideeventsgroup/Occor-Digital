"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CATEGORIES } from "@/lib/data/types";
import { fromLocalInput } from "@/lib/format";
import { guard, repo } from "@/lib/session";

export type FormState = { error?: string; ok?: string } | undefined;

const EntryInput = z.object({
  bookId: z.string().min(1),
  category: z.enum(Object.keys(CATEGORIES) as [keyof typeof CATEGORIES, ...(keyof typeof CATEGORIES)[]]),
  body: z.string().trim().min(3, "Write at least a few words.").max(8000),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Enter when it happened."),
});

export async function submitEntry(org: string, _prev: FormState, form: FormData): Promise<FormState> {
  const parsed = EntryInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the entry." };
  const r = await repo();
  const v = await guard(org, "occurrence.read");
  const book = (await r.books(v.org.id)).find((b) => b.id === parsed.data.bookId);
  if (!book) return { error: "That book is not available to you." };
  await guard(org, "occurrence.entry.create", { siteId: book.siteId });
  try {
    const e = await r.submitEntry(v.org.id, { ...parsed.data, occurredAt: fromLocalInput(parsed.data.occurredAt) });
    revalidatePath(`/o/${org}/occurrence`);
    return { ok: `Entry #${e.entryNo} saved and locked.` };
  } catch (err) {
    return { error: err instanceof Error && !/not found/i.test(err.message) ? err.message : "The entry could not be saved." };
  }
}

const AmendInput = z.object({
  reason: z.string().trim().min(3, "Say why you are amending it.").max(500),
  body: z.string().trim().min(3, "Write the corrected text.").max(8000),
});

export async function amendEntry(org: string, entryId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const parsed = AmendInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const r = await repo();
  const v = await guard(org, "occurrence.read");
  const found = await r.entry(v.org.id, entryId);
  if (!found) return { error: "Entry not found." };
  await guard(org, "occurrence.entry.amend", { siteId: found.entry.siteId, authorId: found.entry.authorUserId });
  await r.amendEntry(v.org.id, entryId, parsed.data);
  revalidatePath(`/o/${org}/occurrence/${entryId}`);
  return { ok: "Amendment added. The original entry is unchanged." };
}

export async function reviewEntry(org: string, entryId: string, form: FormData) {
  const r = await repo();
  const v = await guard(org, "occurrence.read");
  const found = await r.entry(v.org.id, entryId);
  if (!found) redirect(`/o/${org}/occurrence`);
  await guard(org, "occurrence.entry.review", { siteId: found.entry.siteId });
  await r.reviewEntry(v.org.id, entryId, String(form.get("comment") ?? "").slice(0, 2000));
  revalidatePath(`/o/${org}/occurrence/${entryId}`);
}

export async function verifyBook(org: string, bookId: string): Promise<FormState> {
  const r = await repo();
  const v = await guard(org, "occurrence.read");
  const ok = await r.verifyChain(v.org.id, bookId);
  return ok ? { ok: "Verified. Every entry matches its fingerprint and nothing has been changed or removed." } : { error: "The chain does not verify. Contact OCCUR support." };
}
