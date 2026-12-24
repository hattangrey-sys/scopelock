/** Email goes through Resend when a key is set. Without one nothing is sent, and callers must say so. */
export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text }), signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("email failed", res.status);
    return res.ok;
  } catch (e) {
    console.error("email failed", e instanceof Error ? e.name : "unknown");
    return false;
  }
}
