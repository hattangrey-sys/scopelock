import { expect, test } from "@playwright/test";
import { approve, customer, dollars, quoteJob, sheet, signUp } from "./helpers";

/** The whole promise, in a real browser: customer, job, scope, quote, yes, extra work, change order, yes, done, invoice, paid. */
test("from a new customer to a paid invoice", async ({ page, browser }, info) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", (e) => errors.push(String(e)));
  await signUp(page, "Bright Coat Painting");
  const { id, link } = await quoteJob(page);

  // Opening the link isn't an answer.
  const their = await customer(browser, link, info.project.name === "phone" ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {});
  await expect(their.getByText(/painting the hallway/i).first()).toBeVisible();
  await page.goto(`/app/jobs/${id}`);
  await expect(page.getByText(/Quoted|Waiting|quote/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Start the job" })).toHaveCount(0);
  await approve(their);

  // Extra work: one request, two things, one outside the agreement and one inside it.
  await page.goto("/app/check");
  await page.getByLabel("What did they ask for?").fill("Can you also paint the hallway? And you're doing the baseboards too, right?");
  await page.getByRole("button", { name: "Check it against the agreement" }).click();
  await expect(page).toHaveURL(/tab=requests/);
  await expect(page.getByText("Extra work").first()).toBeVisible();
  await expect(page.getByText(/Painting the hallway/).first()).toBeVisible();
  await expect(page.getByText(/^Included$/).first()).toBeVisible();

  await page.getByRole("button", { name: "Price it" }).first().click();
  await expect(page).toHaveURL(/\/change\//);
  await page.getByRole("button", { name: "Send this change order" }).click();
  await sheet(page).getByRole("button", { name: "Yes, continue" }).click();
  await expect(sheet(page).getByRole("heading", { name: /^Send to/ })).toBeVisible();

  // Unapproved work can't be invoiced.
  await page.goto(`/app/jobs/${id}?tab=money`);
  await page.getByRole("button", { name: /invoice/i }).first().click();
  await expect(sheet(page).getByText("CO-1 isn't approved, so it can't be invoiced.")).toBeVisible();
  await expect(sheet(page).getByRole("checkbox")).toHaveCount(1);
  await sheet(page).getByRole("button", { name: "Close" }).click();

  await their.goto(link);
  const agreedBefore = dollars((await their.getByText(/^Project total before/).locator("..").innerText()));
  const change = dollars((await their.getByText("This change", { exact: true }).locator("..").innerText()));
  const after = dollars((await their.getByText(/^New project total/).locator("..").innerText()));
  expect(after).toBeCloseTo(agreedBefore + change, 2);
  await approve(their);

  await page.goto(`/app/jobs/${id}`);
  await page.getByRole("button", { name: /^Start/ }).first().click();
  await page.getByRole("button", { name: /complete|done|finish/i }).first().click();
  await sheet(page).getByText("Prepare the invoice").click();
  await sheet(page).getByRole("button", { name: "Yes, it's complete" }).click();
  await expect(page).toHaveURL(/tab=money/);

  await page.getByRole("button", { name: /invoice/i }).first().click();
  const total = dollars(await sheet(page).getByText(/^Total/).locator("..").innerText());
  expect(total).toBeCloseTo(after, 2);
  await sheet(page).getByRole("button", { name: /^Create/ }).click();
  await expect(page).toHaveURL(/\/app\/invoices\//);
  await page.getByRole("button", { name: "Send this invoice" }).click();
  await sheet(page).getByRole("button", { name: "Yes, continue" }).click();
  await expect(sheet(page).getByRole("heading", { name: /^Send to/ })).toBeVisible();
  await sheet(page).getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Record a payment" })).toBeVisible();

  const pdf = await page.request.get((await page.getByRole("link", { name: "PDF" }).getAttribute("href"))!);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Part, then the rest.
  await page.getByRole("button", { name: "Record a payment" }).click();
  await sheet(page).getByLabel("Amount").fill("100"); await sheet(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/part/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Record a payment" }).click();
  expect(Number(await sheet(page).getByLabel("Amount").inputValue())).toBeCloseTo(total - 100, 2);
  await sheet(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/^Paid$/).first()).toBeVisible();
  await their.goto(link);
  await expect(their.getByText(/paid/i).first()).toBeVisible();

  for (const p of [page, their]) expect(await p.evaluate(() => document.documentElement.scrollWidth - screen.width)).toBeLessThanOrEqual(info.project.name === "phone" ? 0 : 1);
  expect(errors).toEqual([]);
});
