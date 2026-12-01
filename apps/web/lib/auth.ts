import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { appUrl, sendEmail } from "./email";
import { pool } from "./db";

export const MIN_PASSWORD = 15;

/** Better Auth: email and username sign-in, sessions in Postgres, password reset by emailed link. */
function make() {
  return betterAuth({
    appName: "OCCUR",
    baseURL: appUrl(),
    secret: process.env.BETTER_AUTH_SECRET,
    database: pool(),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD,
      maxPasswordLength: 128,
      autoSignIn: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        // Not awaited: the response must not reveal whether the address has an account.
        void sendEmail(user.email, "Reset your OCCUR password", `Hello ${user.name},\n\nUse this link to choose a new password. It works for one hour:\n${url}\n\nIf you did not ask for this, ignore this email.`);
      },
    },
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 30, cookieCache: { enabled: false } },
    advanced: { useSecureCookies: process.env.NODE_ENV === "production" },
    rateLimit: { enabled: true, window: 60, max: 30, customRules: { "/sign-in/*": { window: 60, max: 8 }, "/request-password-reset": { window: 300, max: 5 } } },
    plugins: [username({ minUsernameLength: 4, maxUsernameLength: 64 }), nextCookies()],
  });
}

const g = globalThis as unknown as { __occurAuth?: ReturnType<typeof make> };
/** Created on first use so builds and demo mode never need a database. */
export const auth = () => (g.__occurAuth ??= make());
