import "server-only";
import { and, count, eq, gt, isNull, ne } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { authDb, schema, withScope, type Tx } from "@/db";
import { hashPassword, randomToken, recoveryCode, sha256, tidyCode, verifyPassword } from "./crypto";
import { UserError } from "./errors";
import { rateLimit } from "./rate-limit";
import { withDefaults } from "./settings";

const COOKIE = "scopelock_session";
const DAYS = 30;
const { users, sessions, memberships, businesses, passwordResets, recoveryCodes } = schema;

export type Business = typeof businesses.$inferSelect;
export type Session = { user: { id: string; name: string; email: string }; business: Business; role: "owner" | "admin" | "viewer" };

/** Trusts only the last hop added by the hosting platform's proxy. */
export async function clientInfo() {
  const h = await headers();
  return {
    // Only name a header here that the host always sets itself. Anything else, a visitor could fake.
    ip: (process.env.CLIENT_IP_HEADER && h.get(process.env.CLIENT_IP_HEADER)) || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || h.get("x-real-ip") || "unknown",
    userAgent: (h.get("user-agent") ?? "unknown").slice(0, 300),
  };
}

export async function startSession(userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await authDb().insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: (process.env.APP_URL ?? "").startsWith("https:"), path: "/", expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await authDb().delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.delete(COOKIE);
}

/** Checked against the database once per request; the cookie alone is never trusted. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await authDb()
    .select({ id: users.id, name: users.name, email: users.email })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  if (!row) return null;
  const [member] = await withScope({ userId: row.id }, (tx) =>
    tx.select().from(memberships).where(eq(memberships.userId, row.id)).orderBy(memberships.createdAt).limit(1));
  if (!member) return null;
  const [business] = await withScope({ businessId: member.businessId }, (tx) => tx.select().from(businesses));
  return business ? { user: row, business: withDefaults(business), role: member.role } : null;
});

export async function requireSession(opts?: { onboarding?: boolean }): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!opts?.onboarding && !session.business.onboardedAt) redirect("/onboarding");
  return session;
}

/** Runs a query as the signed-in business. Every page and action goes through this. */
export async function tenant<T>(fn: (tx: Tx, session: Session) => Promise<T>): Promise<T> {
  const session = await requireSession();
  return withScope({ businessId: session.business.id, userId: session.user.id }, (tx) => fn(tx, session));
}

/** For changes. Read-only members are refused here, on the server, whatever the screen shows. */
export async function tenantWrite<T>(fn: (tx: Tx, session: Session) => Promise<T>): Promise<T> {
  return tenant((tx, session) => {
    if (session.role === "viewer") throw new UserError("Your access is view-only.");
    return fn(tx, session);
  });
}

// A real hash of a random value, so a login for an unknown email takes as long as a wrong password.
let decoy: Promise<string> | undefined;

export async function authenticate(email: string, password: string) {
  const { ip } = await clientInfo();
  await rateLimit("login-ip", ip, 30, 900);
  await rateLimit("login-email", email, 10, 900);
  const [user] = await authDb().select().from(users).where(eq(users.email, email));
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (decoy ??= hashPassword(randomToken()))));
  if (!user || !ok) throw new UserError("That email and password don't match an account.");
  return user.id;
}

export async function createPasswordReset(email: string) {
  const [user] = await authDb().select().from(users).where(eq(users.email, email));
  if (!user) return null;
  const token = randomToken();
  await authDb().insert(passwordResets).values({ tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) });
  return token;
}

export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password);
  return authDb().transaction(async (tx) => {
    const [row] = await tx.update(passwordResets).set({ usedAt: new Date() })
      .where(and(eq(passwordResets.tokenHash, sha256(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
      .returning();
    if (!row) throw new UserError("This reset link has expired or was already used. Ask for a new one.");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, row.userId));
    await tx.delete(sessions).where(eq(sessions.userId, row.userId));
    return row.userId;
  });
}

async function checkPassword(userId: string, password: string) {
  await rateLimit("password", userId, 10, 900);
  const [u] = await authDb().select().from(users).where(eq(users.id, userId));
  if (!u || !(await verifyPassword(password, u.passwordHash))) throw new UserError("That isn't your current password.");
}

const others = async (userId: string) => and(eq(sessions.userId, userId), ne(sessions.tokenHash, sha256((await cookies()).get(COOKIE)?.value ?? "")));

/** Signs out every other device too, in case someone else knew the old password. */
export async function changePassword(userId: string, current: string, next: string) {
  await checkPassword(userId, current);
  const passwordHash = await hashPassword(next), rest = await others(userId);
  await authDb().transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
    await tx.delete(sessions).where(rest);
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
  });
}

export const signOutOthers = async (userId: string) => (await authDb().delete(sessions).where(await others(userId)).returning({ at: sessions.createdAt })).length;

export async function loginSummary(userId: string) {
  const [[s], [r]] = await Promise.all([
    authDb().select({ n: count() }).from(sessions).where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date()))),
    authDb().select({ n: count() }).from(recoveryCodes).where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt))),
  ]);
  return { devices: s.n, codes: r.n };
}

/** Replaces any earlier codes. They are returned once and never again: only fingerprints are kept. */
export async function makeRecoveryCodes(userId: string, password: string) {
  await checkPassword(userId, password);
  const codes = Array.from({ length: 8 }, recoveryCode);
  await authDb().transaction(async (tx) => {
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
    await tx.insert(recoveryCodes).values(codes.map((c) => ({ codeHash: sha256(tidyCode(c)), userId })));
  });
  return codes;
}

/** Gives the same answer whether the email or the code is wrong. */
export async function recoverWithCode(email: string, code: string, password: string) {
  const { ip } = await clientInfo();
  await rateLimit("recover-ip", ip, 15, 3600);
  await rateLimit("recover-email", email, 8, 3600);
  const passwordHash = await hashPassword(password);
  return authDb().transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    const [row] = user ? await tx.update(recoveryCodes).set({ usedAt: new Date() })
      .where(and(eq(recoveryCodes.codeHash, sha256(tidyCode(code))), eq(recoveryCodes.userId, user.id), isNull(recoveryCodes.usedAt))).returning() : [];
    if (!user || !row) throw new UserError("That email and recovery code don't match, or the code was already used.");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return user.id;
  });
}
