import { expect, type Browser, type Page } from "@playwright/test";

export const PASSWORD = "a-long-test-password";
let n = 0;
/** Each account gets its own forwarded address, so parallel tests don't share a sign-up limit. */
export async function signUp(page: Page, business: string) {
  const email = `t${Date.now()}${process.pid}${n++}@example.com`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${process.pid % 250}.${Date.now() % 250}.${n}` });
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Robin Tester"); await page.getByLabel("Business name").fill(business);
  await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Your business" })).toBeVisible();
  const next = () => page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("City").fill("Toronto"); await next();
  await page.getByLabel("Province or territory").selectOption({ label: "Ontario" }); await next();
  await expect(page.getByRole("heading", { name: "Your rates" })).toBeVisible(); await next();
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/app$/);
  return email;
}

export const dollars = (s: string) => Number(/-?\$?-?([\d,]+\.\d\d)/.exec(s)![1].replaceAll(",", ""));
export const sheet = (page: Page) => page.locator("dialog[open]");

/** Drafts a living room job for a new customer, sends the quote, and returns the job id and the customer's link. */
export async function quoteJob(page: Page) {
  await page.goto("/app/jobs/new");
  await page.getByLabel("Name", { exact: true }).fill("Casey Customer"); await page.getByLabel("Phone").fill("416-555-0199"); await page.getByLabel("Address").fill("9 Test Lane");
  await page.getByLabel("The work").fill("Paint the living room walls and baseboards, about 600 sq ft, two coats. Repair three small holes. No ceiling, no hallway.");
  await page.getByRole("button", { name: "Draft the scope and price" }).click();
  await expect(page.getByRole("heading", { name: "Check the draft" })).toBeVisible();
  await page.getByLabel("Job name").fill("Living room repaint");
  await page.getByRole("button", { name: "Add an exclusion" }).click();
  await page.keyboard.type("Hallway painting, walls and trim");
  await page.getByRole("button", { name: "Save the quote" }).click();
  await expect(page).toHaveURL(/\/app\/jobs\/[\w-]+\/quote/);
  await page.getByRole("button", { name: "Send this quote" }).click();
  await sheet(page).getByRole("button", { name: "Yes, continue" }).click();
  // The message to the customer opens by itself.
  await expect(sheet(page).getByRole("heading", { name: /^Send to/ })).toBeVisible();
  const text = await sheet(page).getByRole("textbox").inputValue();
  const link = /https?:\/\/\S+\/p\/\S+/.exec(text)![0].replace(/[.,)]+$/, "");
  await sheet(page).getByRole("button", { name: "Close" }).click();
  return { id: /jobs\/([\w-]+)/.exec(page.url())![1], link };
}

/** The customer: another browser, no account. */
export async function customer(browser: Browser, link: string, opts = {}) {
  const context = await browser.newContext(opts), page = await context.newPage();
  await page.goto(link);
  return page;
}
export async function approve(page: Page, name = "Casey Customer") {
  const button = page.getByRole("button", { name: /^Approve/ });
  await expect(button).toBeDisabled();
  await page.getByRole("region", { name: "Your answer" }).getByRole("checkbox").last().check(); await page.getByLabel("Type your full name").first().fill(name);
  await button.click();
  await expect(page.getByRole("heading", { name: `Approved by ${name}` })).toBeVisible();
}
