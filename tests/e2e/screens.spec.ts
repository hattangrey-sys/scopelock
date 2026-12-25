import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Every screen, dark and Sunlight, phone and desktop: no accessibility violations, nothing wider than the screen, no console errors. */
async function check(page: Page, path: string, phone: boolean) {
  const res = await page.goto(path); expect(res!.status(), path).toBe(200);
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0); await expect(page.locator("h1").first()).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map((v) => `${path} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160) + " | " + (n.any[0]?.message ?? "")).join("\n")}`)).toEqual([]);
  if (phone) expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - screen.width), `${path} is too wide`).toBeLessThanOrEqual(0);
}
for (const theme of ["dark", "sun"]) for (const phone of [false, true])
  test(`screens, ${theme}, ${phone ? "phone" : "desktop"}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ baseURL: "http://localhost:3100", ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } }) });
    await context.addCookies([{ name: "theme", value: theme, url: "http://localhost:3100" }]);
    const page = await context.newPage(), errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} ${m.text()}`); });
    for (const path of ["/", "/privacy", "/login", "/signup", "/forgot"]) await check(page, path, phone);
    await page.goto("/"); await page.getByRole("button", { name: "Look around a demo" }).click(); await expect(page).toHaveURL(/\/app$/);
    await page.goto("/app/jobs"); await expect(page.getByRole("link", { name: /Living room repaint/ }).first()).toBeVisible();
    const jobs = [...new Set(await page.locator('a[href^="/app/jobs/"]').evaluateAll((a) => a.map((x) => x.getAttribute("href")!)))].filter((h) => /jobs\/[0-9a-f-]{36}$/.test(h));
    const living = await page.getByRole("link", { name: /Living room repaint/ }).first().getAttribute("href");
    for (const path of ["/app", "/app/jobs", "/app/jobs/new", "/app/check", "/app/customers", "/app/invoices", "/app/calendar", "/app/calendar?view=month", "/app/vault", "/app/prices", "/app/insights", "/app/assistant", "/app/billing", ...["business", "prices", "documents", "reminders", "crew", "login", "connections", "data"].map((t) => `/app/settings?tab=${t}`), ...["scope", "requests", "money", "proof", "timeline"].map((t) => `${living}?tab=${t}`), `${living}/quote`]) await check(page, path, phone);
    expect(jobs.length).toBeGreaterThan(4);
    for (const [list, own] of [["/app/customers", /customers\/[0-9a-f-]{36}/], ["/app/invoices", /invoices\/[0-9a-f-]{36}/]] as const) {
      await page.goto(list); await expect(page.locator("[aria-busy=true]")).toHaveCount(0); await expect(page.locator(`main a[href^="${list}/"]`).first()).toBeVisible(); const first = (await page.locator("main a").evaluateAll((a) => a.map((x) => x.getAttribute("href")!))).find((h) => own.test(h)); await check(page, first!, phone);
    }
    await page.goto(living!); const link = await page.getByRole("link", { name: "See their view" }).getAttribute("href"); await check(page, new URL(link!).pathname, phone);
    expect(errors).toEqual([]);
  });
