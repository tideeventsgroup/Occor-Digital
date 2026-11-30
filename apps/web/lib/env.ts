/** Demo mode runs without any accounts. Each half switches on when its keys are set. */
export const authMode: "clerk" | "demo" =
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY ? "clerk" : "demo";
export const dataMode: "supabase" | "demo" =
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && authMode === "clerk" ? "supabase" : "demo";
