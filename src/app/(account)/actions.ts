"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withScope, schema } from "@/db";
import { eq } from "drizzle-orm";
import { action } from "@/lib/action";
import { authenticate, clientInfo, createPasswordReset, endSession, getSession, recoverWithCode, requireSession, resetPassword, startSession } from "@/lib/auth";
import { emailConfigured, sendEmail } from "@/lib/email";
import { UserError } from "@/lib/errors";
import { email, maybe, maybeEmail, password, taxes, text } from "@/lib/forms";
import { rateLimit } from "@/lib/rate-limit";
import { COUNTRIES, rateSettingsSchema, REGION_TIMEZONES, termsSchema } from "@/lib/settings";
import { createAccount } from "@/services/accounts";
import { createDemo } from "@/services/demo";

export const signUp = action(z.object({ name: text("your name", 100), businessName: text("your business name", 120), email, password }), async (d) => {
  await rateLimit("signup", (await clientInfo()).ip, 10, 3600);
  const { user } = await createAccount(d);
  await startSession(user.id);
});

export const logIn = action(z.object({ email, password: z.string().min(1, "Enter your password.").max(200) }), async (d) => {
  await startSession(await authenticate(d.email, d.password));
});

export async function logOut() {
  await endSession();
  redirect("/");
}

/** Says the same thing whether or not the address has an account. */
export const forgot = action(z.object({ email }), async (d) => {
  if (!emailConfigured()) throw new UserError("Password reset needs an email service, and none is connected on this server. Ask whoever runs it.");
  await rateLimit("reset-ip", (await clientInfo()).ip, 10, 3600);
  await rateLimit("reset-email", d.email, 3, 3600);
  const token = await createPasswordReset(d.email);
  if (token) await sendEmail(d.email, "Reset your ScopeLock password", `Use this link within an hour to choose a new password:\n\n${process.env.APP_URL}/reset?token=${token}\n\nIf you didn't ask for this, ignore it.`);
});

export const reset = action(z.object({ token: z.string().min(20).max(200), password }), async (d) => {
  await rateLimit("reset-use", (await clientInfo()).ip, 20, 3600);
  await startSession(await resetPassword(d.token, d.password));
});

export const recover = action(z.object({ email, code: z.string().trim().min(8, "Enter the whole code.").max(40), password }), async (d) => {
  await startSession(await recoverWithCode(d.email, d.code, d.password));
});

export async function setTheme(theme: string) {
  (await cookies()).set("theme", theme === "sun" ? "sun" : "dark", { path: "/", maxAge: 31_536_000, sameSite: "lax" });
}

export const openDemo = action(z.object({}), async () => {
  if (process.env.DEMO_ENABLED !== "true") throw new UserError("The demo isn't available on this server.");
  await rateLimit("demo", (await clientInfo()).ip, 10, 3600);
  if (await getSession()) await endSession();
  await startSession(await createDemo());
});

export const finishOnboarding = action(z.object({
  name: text("your business name", 120), trade: z.string().max(30), phone: maybe(40), email: maybeEmail, address: maybe(), city: maybe(100), region: maybe(100), postalCode: maybe(20),
  country: z.string().refine((c) => c in COUNTRIES, "Choose a country."), units: z.enum(["imperial", "metric"]), taxNumber: maybe(60), taxes, rates: rateSettingsSchema.partial(), terms: termsSchema.partial(), brandColor: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour."),
}), async (d) => {
  const s = await requireSession({ onboarding: true });
  const c = COUNTRIES[d.country];
  await withScope({ businessId: s.business.id, userId: s.user.id }, (tx) => tx.update(schema.businesses).set({
    ...d, currency: c.currency, locale: c.locale, timezone: (d.country === "CA" && REGION_TIMEZONES[d.region ?? ""]) || c.timezone,
    rates: { ...s.business.rates, ...d.rates }, terms: { ...s.business.terms, ...d.terms }, onboardedAt: s.business.onboardedAt ?? new Date(),
  }).where(eq(schema.businesses.id, s.business.id)));
});
