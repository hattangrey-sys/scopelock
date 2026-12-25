import { expect, test } from "@playwright/test";
import { approve, customer, dollars, PASSWORD, quoteJob, sheet, signUp } from "./helpers";

test("a supplier's list feeds the next quote, with its source on every line", async ({ page }) => {
  await signUp(page, "Price Book Painting");
  await page.goto("/app/prices");
  await page.getByRole("button", { name: "Import a price list" }).click();
  await sheet(page).locator('input[type="file"]').setInputFiles({ name: "excel.csv", mimeType: "text/csv", buffer: Buffer.from("PK\x03\x04 not a csv") });
  await expect(page.getByText(/That's an Excel file/)).toBeVisible();
  await sheet(page).locator('input[type="file"]').setInputFiles({ name: "list.csv", mimeType: "text/csv", buffer: Buffer.from("Sample Supply\nItem #,Description,Size,Retail,Net Price\nA1,Eggshell white,GAL,80.00,50.00\nA2,Tape,EA,9.00,call for price\nA3,Roller,EA,12.00,8.50\n") });
  await expect(sheet(page).getByRole("heading", { name: "2 prices found" })).toBeVisible();
  await expect(sheet(page).getByText("1 row will be left out")).toBeVisible();
  await sheet(page).getByLabel("Supplier").fill("Sample Supply");
  await sheet(page).getByRole("button", { name: "Import 2 prices" }).click();
  await expect(page.getByText("2 added.")).toBeVisible();
  await page.getByRole("button", { name: /Eggshell white/ }).click();
  await sheet(page).getByLabel("Use on new quotes for").selectOption("walls");
  await sheet(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/used for walls/)).toBeVisible();

  await page.goto("/app/jobs/new");
  await page.getByLabel("Name", { exact: true }).fill("Casey Customer");
  await page.getByLabel("The work").fill("Paint 800 sq ft of living room walls, two coats.");
  await page.getByRole("button", { name: "Draft the scope and price" }).click();
  await expect(page.getByText(/^Sample Supply, .*plus your \d+% markup$/)).toBeVisible();
  await page.getByRole("button", { name: "From your price book" }).click();
  await sheet(page).getByLabel("Search your price book").fill("roll");
  await sheet(page).getByRole("button", { name: /Roller/ }).click();
  await expect(page.getByText(/^Sample Supply, .*plus your/)).toHaveCount(2);

  // A subcontractor's price follows your cost at your markup, until you type your own.
  await page.getByRole("button", { name: "Subcontractors", exact: true }).click();
  await page.getByLabel("Description").last().fill("Drywaller"); await page.getByLabel("Your total cost (private)").last().fill("400");
  await expect(page.getByLabel("Price each").last()).toHaveValue("440");
  await page.getByLabel("Price each").last().fill("500"); await page.getByLabel("Your total cost (private)").last().fill("420");
  await expect(page.getByLabel("Price each").last()).toHaveValue("500");
  await page.getByText("How firm these prices are").click(); await expect(page.getByText("Supplier prices")).toBeVisible();
  await page.getByRole("button", { name: "Save the quote" }).click();
  await expect(page).toHaveURL(/\/quote/);
  await expect(page.getByText("Drywaller").first()).toBeVisible(); await expect(page.locator("main")).not.toContainText(/Sample Supply|private|markup/);
});

test("crew costs, a customer's message, and finishing with the invoice ready", async ({ page, browser }) => {
  await signUp(page, "Finish Line Painting");
  await page.goto("/app/settings?tab=crew"); await page.getByRole("button", { name: "Add someone" }).click();
  await sheet(page).getByLabel("Name").fill("Jo Brush"); await sheet(page).getByLabel("An hour costs you").fill("41"); await sheet(page).getByRole("button", { name: "Save" }).click(); await expect(page.getByText("Jo Brush")).toBeVisible();
  const { id, link } = await quoteJob(page);
  const their = await customer(browser, link); await approve(their);
  await their.getByLabel("Your message").fill("Can you also paint the hallway?"); await their.getByRole("button", { name: "Send the message" }).click(); await expect(their.getByText("Sent", { exact: true })).toBeVisible();

  await page.goto("/app"); await page.getByRole("link", { name: "Check it", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Casey Customer wrote to you" })).toBeVisible();
  await expect(page.getByLabel("What did they ask for?")).toHaveValue("Can you also paint the hallway?");
  await page.getByRole("button", { name: "Check it against the agreement" }).click();
  await expect(page.getByText("Extra work").first()).toBeVisible(); await expect(page.getByText(/on their page/).first()).toBeVisible();

  await page.goto(`/app/jobs/${id}`); await page.goto(`/app/jobs/${id}?tab=requests`);
  await page.getByRole("button", { name: "Price it" }).first().click(); await expect(page).toHaveURL(/\/change\//);
  await page.goto(`/app/jobs/${id}?tab=money`); await page.getByRole("button", { name: "Add a cost" }).click();
  await sheet(page).getByLabel("Who worked").selectOption({ label: "Jo Brush" }); await sheet(page).getByLabel("What for").fill("Prep"); await sheet(page).getByLabel("Hours", { exact: true }).fill("10");
  await expect(sheet(page).getByText(/\$410\.00 at Jo Brush's cost/)).toBeVisible(); await sheet(page).getByRole("button", { name: "Save the cost" }).click();
  await expect(page.getByText(/Labour, Jo Brush, 10 hours/)).toBeVisible();
  await page.getByRole("button", { name: "Record a deposit" }).click(); await sheet(page).getByLabel("Amount").fill("100"); await sheet(page).getByRole("button", { name: "Save" }).click(); await expect(page.getByText(/Will come off the next invoice/)).toBeVisible();

  // The change order is still a draft. Sending it leaves the job startable, and unapproved work off the invoice.
  await page.goto(`/app/jobs/${id}`); await page.getByRole("link", { name: "Check and send" }).click(); await page.getByRole("button", { name: "Send this change order" }).click(); await sheet(page).getByRole("button", { name: "Yes, continue" }).click(); await expect(sheet(page).getByRole("heading", { name: /^Send to/ })).toBeVisible();
  await page.goto(`/app/jobs/${id}`); await page.getByRole("button", { name: "Start the job" }).click();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(sheet(page).getByText(/CO-1 isn't approved, so it can't be invoiced/)).toBeVisible(); await expect(sheet(page).getByText(/no photos of the finished work/)).toBeVisible();
  await sheet(page).getByRole("button", { name: "Yes, it's complete" }).click();
  await expect(page).toHaveURL(/\/app\/invoices\//); await expect(page.locator("main")).not.toContainText(/hallway, two coats/i);
  await expect(page.getByText(/Q-1001/).first()).toBeVisible(); expect(dollars(await page.getByText(/^(Received|Paid|Less).*/).first().locator("..").innerText())).toBe(100);
});

test("a customer asks for a change, gets a reply, then approves the new version", async ({ page, browser }) => {
  await signUp(page, "Back And Forth Painting");
  const { id, link } = await quoteJob(page), their = await customer(browser, link, { viewport: { width: 390, height: 800 } });
  await their.getByLabel("Your message").fill("Can you do it in satin instead?"); await their.getByLabel("I'd like Q-1001 changed before I approve it").check(); await their.getByRole("button", { name: "Send the message" }).click();
  await expect(their.getByText(/^You asked for a change\./)).toBeVisible();
  expect(await their.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await page.goto("/app"); await expect(page.getByText("Casey Customer wants a change to Q-1001")).toBeVisible();
  await page.getByRole("link", { name: "Open it", exact: true }).click(); await expect(page).toHaveURL(/\/quote/); await expect(page.getByText("“Can you do it in satin instead?”")).toBeVisible();
  await page.getByRole("link", { name: "reply to them" }).click();
  await page.getByLabel("Reply to Casey Customer").fill("Yes, satin is the same price. New version coming."); await page.getByRole("button", { name: "Post the reply" }).click(); await expect(page.getByText("You, just now")).toBeVisible();
  await page.goto("/app"); await expect(page.getByText("wants a change")).toHaveCount(0);
  await their.reload(); await expect(their.getByRole("list", { name: "Messages" }).getByText("Yes, satin is the same price. New version coming.")).toBeVisible();

  await page.goto(`/app/jobs/${id}/quote`); await page.getByRole("button", { name: "Revise it" }).click(); await page.getByRole("button", { name: "Add included work" }).click(); await page.keyboard.type("Satin finish on all walls"); await page.getByRole("button", { name: /^Save/ }).first().click();
  await page.getByRole("button", { name: "Send this quote" }).click(); await sheet(page).getByRole("button", { name: "Yes, continue" }).click(); await expect(sheet(page).getByRole("heading", { name: /^Send to/ })).toBeVisible();
  await their.reload(); await expect(their.getByText(/^You asked for a change\./)).toHaveCount(0); await expect(their.getByText("Satin finish on all walls")).toBeVisible();
  await approve(their); await page.goto(`/app/jobs/${id}`); await expect(page.getByText("Ready to start")).toBeVisible();
});

test("recovery codes and a changed password", async ({ page, browser }) => {
  const email = await signUp(page, "Locked Out Painting"), headers = { "x-forwarded-for": `10.9.${Date.now() % 250}.7` };
  const other = await (await browser.newContext({ extraHTTPHeaders: headers })).newPage();
  const logIn = async (password: string) => { await other.goto("/login"); await other.getByLabel("Email").fill(email); await other.getByLabel("Password").fill(password); await other.getByRole("button", { name: "Log in" }).click(); };
  await logIn(PASSWORD); await expect(other).toHaveURL(/\/app$/);

  await page.goto("/app/settings?tab=login"); await expect(page.getByText(/logged in on 2 browsers/)).toBeVisible();
  await page.getByLabel("Your password").fill("wrong-password"); await page.getByRole("button", { name: "Make recovery codes" }).click(); await expect(page.getByText("That isn't your current password.")).toBeVisible();
  await page.getByLabel("Your password").fill(PASSWORD); await page.getByRole("button", { name: "Make recovery codes" }).click();
  await expect(page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem")).toHaveCount(8);
  const codes = await page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem").allInnerTexts(); expect(new Set(codes).size).toBe(8); expect(codes[0]).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  await page.getByLabel("Current password").fill(PASSWORD); await page.getByLabel("New password").fill("second-long-password"); await page.getByRole("button", { name: "Change it" }).click(); await expect(page.getByText("Password changed")).toBeVisible();
  await page.reload(); await expect(page.getByText("You're only logged in here.")).toBeVisible();
  await other.goto("/app"); await expect(other).toHaveURL(/\/login/);
  await logIn(PASSWORD); await expect(other.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();

  const recover = async (code: string) => { await other.goto("/forgot"); await other.getByLabel("Email").fill(email); await other.getByLabel("Recovery code").fill(code); await other.getByLabel("New password").fill("third-long-password"); await other.getByRole("button", { name: "Save and log in" }).click(); };
  await recover("AAAA-BBBB-CCCC"); await expect(other.getByText(/don't match, or the code was already used/)).toBeVisible();
  await recover(codes[0].toLowerCase().replaceAll("-", " ")); await expect(other).toHaveURL(/\/app$/);
  await page.goto("/app"); await expect(page).toHaveURL(/\/login/);
  await recover(codes[0]); await expect(other.getByText(/already used/)).toBeVisible();
});
