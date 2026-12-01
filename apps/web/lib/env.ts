/**
 * Demo mode runs without any accounts or database. Live mode switches on when both a database
 * connection and the Better Auth secret are set.
 */
export const authMode: "live" | "demo" = process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET ? "live" : "demo";
export const dataMode: "postgres" | "demo" = authMode === "live" ? "postgres" : "demo";
