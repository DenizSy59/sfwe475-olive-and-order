// The acceptance criteria of the SRS (section 9), in order, against a fresh seed.
import { expect, test, type Browser, type Page } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const PASSWORD = "olive-demo-2026"; // seeded demo accounts, see db/seed.sql

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle"); // let React take over the forms
}

async function newPage(browser: Browser) {
  return (await browser.newContext()).newPage();
}

async function logIn(browser: Browser, email: string) {
  const page = await newPage(browser);
  await open(page, "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return page;
}

async function openOrder(browser: Browser, order: string, code: string) {
  const page = await newPage(browser);
  await open(page, "/");
  await page.getByLabel("Order number").fill(order);
  await page.getByLabel("Lookup code").fill(code);
  await page.getByRole("button", { name: "Open my order" }).click();
  await expect(page.getByRole("heading", { name: `Order ${order}` })).toBeVisible();
  return page;
}

async function fillReturn(page: Page, item: string, quantity: string) {
  await page.getByLabel(new RegExp(item)).fill(quantity);
  await page.getByLabel("Reason", { exact: true }).selectOption("damaged");
  await page.getByLabel("Tell us more").fill("It arrived cracked.");
}

const savedId = (page: Page) => Number(new URL(page.url()).pathname.split("/").pop());

let first = 0;
let second = 0;
let special = 0;

// The smoke test from the Week 7 lab, applied to this app.
test("smoke: clean console, field errors, keyboard only, data survives a refresh", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));

  await open(page, "/");
  await page.keyboard.press("Tab"); // skip link
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByLabel("Order number").focus();
  await page.keyboard.type("1902");
  await page.keyboard.press("Tab");
  await page.keyboard.type("OLIVE-1902");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Order 1902" })).toBeVisible();

  // empty form: a message next to each field, linked to it
  await page.getByRole("button", { name: "Start return" }).press("Enter");
  const reason = page.getByLabel("Reason", { exact: true });
  await expect(reason).toHaveAttribute("aria-invalid", "true");
  await expect(reason).toHaveAccessibleDescription("Choose a reason.");
  await expect(page.locator("#reason-error")).toContainText("at least 5 characters");
  await expect(page.locator("#lines-error")).toContainText("at least one item");

  await fillReturn(page, "Cotton apron", "1");
  await page.getByRole("button", { name: "Start return" }).press("Enter");
  await expect(page.getByText("Your request was saved")).toBeVisible();
  second = savedId(page); // support rejects this one in a later test
  await page.reload();
  await expect(page.getByText("Current status: Requested")).toBeVisible();
  expect(errors).toEqual([]);
});

test("1 a wrong lookup code is refused", async ({ page }) => {
  await open(page, "/");
  await page.getByLabel("Order number").fill("1901");
  await page.getByLabel("Lookup code").fill("WRONG");
  await page.getByRole("button", { name: "Open my order" }).click();
  await expect(page.getByText("The order number or lookup code is wrong.")).toBeVisible();
});

test("2-3 start a return; the quantity cannot pass what was ordered", async ({ browser }) => {
  const page = await openOrder(browser, "1901", "OLIVE-1901");
  await fillReturn(page, "Ceramic bowl", "3");
  await expect(page.getByLabel(/Ceramic bowl/)).toHaveValue("2"); // the box stops at what was ordered
  await expect(page.getByText('You can return at most 2 of "Ceramic bowl".')).toBeVisible();

  await page.getByLabel(/Ceramic bowl/).fill("1");
  await page.getByRole("button", { name: "Start return" }).click();
  await expect(page.getByText("Your request was saved")).toBeVisible();
  first = savedId(page);

  // one waiting request per order: there is no second form, only an edit link
  await open(page, "/orders/1901");
  await expect(page.getByRole("button", { name: "Start return" })).toHaveCount(0);
  await page.getByRole("link", { name: `Edit return ${first}` }).click();
  await expect(page.getByLabel(/Ceramic bowl/)).toHaveValue("1");
  await page.getByLabel("Tell us more").fill("The bowl arrived in two pieces.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Your changes were saved.")).toBeVisible();
  await expect(page.getByText("The bowl arrived in two pieces.")).toBeVisible();
});

test("4 an order outside the window is refused and shows the order date", async ({ browser }) => {
  const page = await openOrder(browser, "1842", "OLIVE-1842");
  await expect(page.locator(".warning")).toContainText("This order was placed on");
  await fillReturn(page, "Wool scarf", "1");
  await page.getByRole("button", { name: "Try to start a return" }).click();
  await expect(page.locator(".error-box")).toContainText("The return window is 30 days.");
  await expect(page.getByLabel("Reason", { exact: true })).toHaveValue("damaged"); // docs/bugs.md: it used to empty
});

test("11a the customer asks for a special review and support escalates it", async ({ browser }) => {
  const customer = await openOrder(browser, "1842", "OLIVE-1842");
  await fillReturn(customer, "Wool scarf", "1");
  await customer.getByLabel("Ask for a special review").check();
  await customer.getByLabel("What happened?").fill("The parcel was delivered two weeks late.");
  await customer.getByRole("button", { name: "Ask for special review" }).click();
  await expect(customer.getByText("Your request was saved")).toBeVisible();
  special = savedId(customer);

  const support = await logIn(browser, "support@example.com");
  await open(support, `/staff/returns/${special}`);
  await support.getByRole("button", { name: "Escalate to administrator" }).click();
  await expect(support.locator("#reason-error")).toContainText("Write a note");
  await support.getByLabel("Reason or note").fill("SECRET courier claim is not confirmed yet");
  await support.getByRole("button", { name: "Escalate to administrator" }).click();
  await expect(support.getByText("Status is now Escalated.")).toBeVisible();
});

test("5 and 8 staff approve one, reject another, and add a note", async ({ browser }) => {
  const support = await logIn(browser, "support@example.com");
  await expect(support.getByRole("link", { name: `Return ${first}`, exact: true })).toBeVisible();
  await expect(support.getByText("Page 1 of")).toBeVisible();

  await open(support, `/staff/returns/${first}`);
  await support.getByLabel("New internal note").fill("SECRET customer called twice");
  await support.getByRole("button", { name: "Add note" }).click();
  await expect(support.getByText("Note added.")).toBeVisible();
  await support.getByRole("button", { name: "Approve" }).click();
  await expect(support.getByText("Status is now Approved.")).toBeVisible();

  await open(support, `/staff/returns/${second}`);
  await support.getByRole("button", { name: "Reject" }).click();
  await expect(support.getByText("Status is now Rejected.")).toBeVisible();
});

test("the customer sends the approved items back", async ({ browser }) => {
  const customer = await logIn(browser, "ayse@example.com");
  await open(customer, `/returns/${first}`);
  await customer.getByLabel("Sent with").selectOption("Cargo company");
  await customer.getByLabel("Tracking number").fill("TR-12345");
  await customer.getByRole("button", { name: "I have sent it" }).click();
  await expect(customer.getByText("Your parcel is on its way")).toBeVisible();

  const warehouse = await logIn(browser, "warehouse@example.com");
  await open(warehouse, `/staff/returns/${first}`);
  await expect(warehouse.getByText("TR-12345")).toBeVisible();
});

test("6-7 inspection is refused before Received, then saved", async ({ browser }) => {
  const warehouse = await logIn(browser, "warehouse@example.com");
  await open(warehouse, `/staff/returns/${first}`);
  await warehouse.getByLabel("Damaged").check();
  await warehouse.getByRole("button", { name: "Save inspection" }).click();
  await expect(warehouse.locator(".error-box")).toContainText("cannot go from Approved to Inspected");
  await expect(warehouse.getByLabel("Damaged")).toBeChecked(); // the choice is not lost

  await warehouse.getByRole("button", { name: "Mark items received" }).click();
  await expect(warehouse.getByText("Status is now Received.")).toBeVisible();
  await warehouse.getByLabel("Damaged").check();
  await warehouse.getByRole("button", { name: "Save inspection" }).click();
  await expect(warehouse.getByText("(damaged)")).toBeVisible();
});

test("8-9 the customer sees the status but never the notes", async ({ browser }) => {
  const customer = await logIn(browser, "ayse@example.com");
  await open(customer, `/returns/${first}`);
  await expect(customer.getByText("Current status: Inspected")).toBeVisible();
  expect(await customer.content()).not.toContain("SECRET");
});

test("11b the administrator approves the escalated case", async ({ browser }) => {
  const admin = await logIn(browser, "admin@example.com");
  await open(admin, `/staff/returns/${special}`);
  await admin.getByLabel("Reason or note").fill("The courier confirmed the delay.");
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByText("Status is now Approved.")).toBeVisible();

  const customer = await openOrder(browser, "1842", "OLIVE-1842");
  await open(customer, `/returns/${special}`);
  await expect(customer.getByText("The courier confirmed the delay.")).toBeVisible();
  expect(await customer.content()).not.toContain("SECRET");
});

test("10 the administrator changes the window and eligibility follows", async ({ browser }) => {
  const customer = await openOrder(browser, "1950", "OLIVE-1950");
  await expect(customer.locator(".notice")).toContainText("You can return items until");

  const admin = await logIn(browser, "admin@example.com");
  await open(admin, "/admin/settings");
  await admin.getByLabel("Return window in days").fill("2");
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("The return window is now 2 days.")).toBeVisible();

  await customer.reload();
  await expect(customer.locator(".warning")).toContainText("The return window is 2 days.");
});

test("the API answers with the status codes of the SRS", async ({ browser, request }) => {
  expect((await request.get(`/api/returns/${first}`)).status()).toBe(401);
  expect((await request.post("/api/lookup", { data: { orderId: 1901, lookupCode: "no" } })).status()).toBe(401);

  const mehmet = await logIn(browser, "mehmet@example.com");
  expect((await mehmet.request.get("/api/orders/1901")).status()).toBe(403);
  expect((await mehmet.request.get(`/api/returns/${first}`)).status()).toBe(403);
  expect((await mehmet.request.get("/api/returns/9999")).status()).toBe(404);
  const own = { orderId: 1950, outcome: "refund", reasonCategory: "other", reason: "Testing the API", lines: [{ orderLineId: 8, quantity: 9 }] };
  expect((await mehmet.request.post("/api/returns", { data: own })).status()).toBe(400);
  expect((await mehmet.request.post("/api/returns", { data: { ...own, lines: [{ orderLineId: 8, quantity: 1 }], eligible: true } })).status()).toBe(409);
  expect((await mehmet.request.patch(`/api/returns/${first}/status`, { data: { to: "Closed" } })).status()).toBe(403);

  const support = await logIn(browser, "support@example.com");
  const illegal = await support.request.patch(`/api/returns/${second}/status`, { data: { to: "Received" } });
  expect(illegal.status()).toBe(409);
  expect(await illegal.json()).toMatchObject({ ok: false, status: 409 });
});

test("a page number past the end goes to the last page; safety headers are set", async ({ browser, request }) => {
  const support = await logIn(browser, "support@example.com");
  await support.goto("/staff?page=99");
  await expect(support).not.toHaveURL(/page=99/);
  await expect(support.getByText(/Page (\d+) of \1 /)).toBeVisible();
  const headers = (await request.get("/")).headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("support searches the queue", async ({ browser }) => {
  const support = await logIn(browser, "support@example.com");
  await support.getByRole("searchbox").fill("1801");
  await support.getByRole("button", { name: "Search" }).click();
  await expect(support.getByText("Page 1 of 1 (1 requests)")).toBeVisible();
  await expect(support.getByRole("link", { name: "Return 1", exact: true })).toBeVisible();
});

test("the customer deletes a waiting request", async ({ browser }) => {
  const page = await openOrder(browser, "1700", "OLIVE-1700");
  await fillReturn(page, "Tea towel", "1");
  await page.getByLabel("Ask for a special review").check();
  await page.getByLabel("What happened?").fill("The parcel arrived very late.");
  await page.getByRole("button", { name: "Ask for special review" }).click();
  await expect(page.getByText("Your request was saved")).toBeVisible();
  const id = savedId(page);

  await page.getByText("Delete request").click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByText(`Return ${id} was deleted.`)).toBeVisible();
  await expect(page.getByRole("link", { name: `Return ${id}`, exact: true })).toHaveCount(0);
});
