import { bearerAuth } from "hono/bearer-auth";
import { defineHandler } from "void";
import { getAuth } from "void/auth";
import { db, eq } from "void/db";
import { env } from "void/env";

// Temporarily enable with a random server secret, then remove the secret after
// provisioning. This route never accepts user-supplied identities or passwords.
export const POST = defineHandler(
  async (context, next) => {
    if (!env.ACCOUNT_SETUP_TOKEN) return context.notFound();
    return bearerAuth({ token: env.ACCOUNT_SETUP_TOKEN })(context, next);
  },
  async (context) => {
    const { userTable } = await import("@auth-schema");
    const auth = getAuth(context);
    const accounts = [
      { email: env.OWNER_EMAIL, name: "Yan" },
      { email: env.MJ_EMAIL, name: "MJ" },
    ];
    const results = [];
    for (const account of accounts) {
      const existing = await db
        .select({ id: userTable.id })
        .from(userTable)
        .where(eq(userTable.email, account.email))
        .get();
      if (!existing) {
        await auth.api.createUser({
          body: {
            ...account,
            password: `${crypto.randomUUID()}${crypto.randomUUID()}`,
            role: "user",
            data: { emailVerified: true },
          },
        });
      }
      await auth.api.requestPasswordReset({
        body: { email: account.email, redirectTo: "https://camping.christmas/?reset-password=1" },
      });
      results.push({ name: account.name, created: !existing, setupEmailRequested: true });
    }
    return { accounts: results };
  },
);
