import { expect, test } from "@playwright/test";
import { approve, customer, PASSWORD, quoteJob, sheet, signUp } from "./helpers";

test("one contractor can't open another's records", async ({ page, browser }) => {
  await signUp(page, "First Painting");
  const { id } = await quoteJob(page);
  const context = await browser.newContext({ baseURL: "http://localhost:3100" }), other = await context.newPage();
  await signUp(other, "Second Painting");
  await other.goto(`/app/jobs/${id}`);
  await expect(other.getByText("Living room repaint")).toHaveCount(0);
  await expect(other.getByText("Casey Customer")).toHaveCount(0);
  for (const path of [`/api/jobs/${id}/record`, `/app/jobs/${id}/quote`]) expect(await (await other.request.get(path)).text()).not.toContain("Casey");
  await other.goto("/app/customers"); await expect(other.getByText("Casey Customer")).toHaveCount(0);
});

test("signed-out visitors and bad passwords get nowhere", async ({ page }) => {
  for (const path of ["/app", "/app/customers", "/app/settings"]) { await page.goto(path); await expect(page).toHaveURL(/\/login/); }
  for (const path of ["/api/export", "/api/export/invoices", "/api/files/00000000-0000-4000-8000-000000000000"]) expect((await page.request.get(path, { maxRedirects: 0 })).status()).not.toBe(200);
  const email = await signUp(page, "Locked Painting");
  await page.context().clearCookies(); await page.goto("/login");
  await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill("wrong-password-here"); await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible(); await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Password").fill(PASSWORD); await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test("customer links: tampered and switched off", async ({ page, browser }) => {
  await signUp(page, "Link Painting");
  const { id, link } = await quoteJob(page);
  const their = await customer(browser, link);
  await expect(their.getByRole("button", { name: /^Approve/ })).toBeVisible();
  const cut = link.slice(0, -1) + (link.endsWith("A") ? "B" : "A");
  await their.goto(cut); await expect(their.getByText("Casey Customer")).toHaveCount(0); await expect(their.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  await page.goto(`/app/jobs/${id}`);
  await their.goto(link); await their.getByRole("region", { name: "Your answer" }).getByRole("checkbox").last().check(); await their.getByLabel("Type your full name").first().fill("Casey Customer");
  await page.getByRole("button", { name: "Switch off" }).click(); await sheet(page).getByRole("button", { name: "Switch it off" }).click();
  await expect(page.getByText("no working customer link")).toBeVisible();
  // They still have the page open, and press Approve.
  await their.getByRole("button", { name: /^Approve/ }).click();
  await expect(their.getByText(/Approved by/)).toHaveCount(0);
  await their.goto(link); await expect(their.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
});

test("a revised quote can't be approved from an old page", async ({ page, browser }) => {
  await signUp(page, "Version Painting");
  const { link } = await quoteJob(page), their = await customer(browser, link);
  await their.getByRole("region", { name: "Your answer" }).getByRole("checkbox").last().check(); await their.getByLabel("Type your full name").first().fill("Casey Customer");
  await page.getByRole("button", { name: "Revise it" }).click(); await page.getByLabel("Discount").fill("50");
  await page.getByRole("button", { name: "Save and preview" }).click(); await page.getByRole("button", { name: "Send this quote" }).click(); await sheet(page).getByRole("button", { name: "Yes, continue" }).click();
  await expect(page.getByText(/Version 2/i).first()).toBeVisible();
  await their.getByRole("button", { name: /^Approve/ }).click();
  await expect(their.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible(); await expect(their.getByText(/Approved by/)).toHaveCount(0);
  await their.goto(link); await approve(their);
});

test("the contractor can't approve their own quote from their login", async ({ page }) => {
  await signUp(page, "Self Painting"); const { link } = await quoteJob(page);
  await page.goto(link); await page.getByRole("region", { name: "Your answer" }).getByRole("checkbox").last().check(); await page.getByLabel("Type your full name").first().fill("Casey Customer");
  await page.getByRole("button", { name: /^Approve/ }).click();
  await expect(page.getByText("Only your customer can answer this")).toBeVisible(); await expect(page.getByText(/Approved by/)).toHaveCount(0);
});

test("a dropped connection keeps what was typed", async ({ page, context }) => {
  await signUp(page, "Offline Painting"); await page.goto("/app/jobs/new");
  const words = "Paint two bedrooms, walls only, two coats.";
  await page.getByLabel("The work").fill(words);
  await context.setOffline(true); await page.getByRole("button", { name: "Draft the scope and price" }).click();
  await expect(page.getByText("Couldn't reach ScopeLock")).toBeVisible(); await expect(page.getByLabel("The work")).toHaveValue(words);
  await context.setOffline(false); await page.getByRole("button", { name: "Draft the scope and price" }).click();
  await expect(page.getByRole("heading", { name: "Check the draft" })).toBeVisible();
});

test("Claude being down doesn't stop the work, and the screen says so", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: "http://localhost:3101" }), page = await context.newPage();
  await signUp(page, "Fallback Painting");
  const { link } = await quoteJob(page);
  await approve(await customer(browser, link));
  await page.goto("/app/check"); await page.getByLabel("What did they ask for?").fill("Can you also paint the hallway?");
  await page.getByRole("button", { name: "Check it against the agreement" }).click();
  await expect(page).toHaveURL(/tab=requests/); await expect(page.getByText("Extra work").first()).toBeVisible();
  await expect(page.getByText(/built-in/i).first()).toBeVisible();
});

test("the demo is labelled, and its assistant answers from its own records", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Look around a demo" }).click();
  await expect(page).toHaveURL(/\/app$/); await expect(page.getByText(/Every person and number here is invented/)).toBeVisible();
  await page.goto("/app/assistant");
  await page.getByRole("textbox").fill("Which jobs are currently losing money?"); await page.keyboard.press("Enter");
  await expect(page.getByText(/Fence and deck stain/).first()).toBeVisible();
});

test("the checker on the front page works before you sign up", async ({ page }) => {
  await page.goto("/"); await page.getByLabel("Then the customer texts you").fill("Are you painting the baseboards?");
  await expect(page.getByText("Nothing to charge.")).toBeVisible();
  await page.getByLabel("Then the customer texts you").fill("Could you paint the ceiling as well?");
  await expect(page.getByText("Extra work", { exact: true })).toBeVisible();
});

test("a slow connection shows that the tap was heard", async ({ page }) => {
  await signUp(page, "Slow Painting");
  await page.route("**/app/customers**", async (r) => { await new Promise((done) => setTimeout(done, 1500)); await r.continue().catch(() => {}); });
  const link = page.getByRole("navigation", { name: "Main" }).first().getByRole("link", { name: "Customers" });
  await link.click();
  await expect(page.locator(".going")).toBeAttached(); await expect(link).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Customers", level: 1 })).toBeVisible();
  await expect(page.locator(".going")).toHaveCount(0);
});

test("saving a quote without a name goes back to the name, and keeps the work", async ({ page }) => {
  await signUp(page, "Forgetful Painting"); await page.goto("/app/jobs/new");
  await page.getByLabel("The work").fill("Paint the master and hallway walls, two coats.");
  await page.getByRole("button", { name: "Draft the scope and price" }).click(); await page.getByRole("button", { name: "Save the quote" }).click();
  await expect(page.getByText("Enter the customer's name.")).toBeVisible();
  const name = page.getByLabel("Name", { exact: true });
  await expect(name).toBeFocused(); await expect(name).toBeInViewport();
  await page.keyboard.type("Casey Customer"); await page.getByRole("button", { name: "Save the quote" }).click();
  await expect(page).toHaveURL(/\/quote$/); await expect(page.getByText(/master bedroom and hallway/).first()).toBeVisible();
});
