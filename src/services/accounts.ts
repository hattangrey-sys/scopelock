import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { authDb, schema, withScope } from "@/db";
import { hashPassword } from "@/lib/crypto";
import { UserError } from "@/lib/errors";
import { CA_REGIONS, DEFAULT_AUTOMATION, DEFAULT_RATES, DEFAULT_TERMS } from "@/lib/settings";

export async function createAccount(input: { name: string; email: string; password: string; businessName: string; isDemo?: boolean }) {
  // Nobody logs in to a demo by password. "none" never verifies, and skipping the hash makes demos open sooner on small servers.
  const passwordHash = input.isDemo ? "none" : await hashPassword(input.password);
  const businessId = randomUUID();
  return withScope({ businessId }, async (tx) => {
    const [user] = await tx.insert(schema.users).values({ name: input.name, email: input.email, passwordHash }).onConflictDoNothing().returning();
    if (!user) throw new UserError("An account with that email already exists. Log in instead.");
    const [business] = await tx.insert(schema.businesses).values({
      id: businessId, name: input.businessName, email: input.email, region: "ON", taxes: CA_REGIONS.ON.taxes, rates: DEFAULT_RATES, terms: DEFAULT_TERMS, automation: DEFAULT_AUTOMATION, isDemo: input.isDemo ?? false,
    }).returning();
    await tx.insert(schema.memberships).values({ businessId, userId: user.id, role: "owner" });
    return { user, business };
  });
}

export const emailTaken = async (email: string) => (await authDb().select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email))).length > 0;
