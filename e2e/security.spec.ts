// Attack tests: injection strings, forged Server Action calls, stolen paths and cookies.
import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { seed } from "../scripts/db.mjs";
import { testUrl } from "../tests/test-db";

const PASSWORD = "olive-demo-2026"; // seeded demo accounts, see db/seed.sql

test.describe.configure({ mode: "serial" });
test.beforeAll(() => seed(testUrl));
test.afterAll(() => seed(testUrl)); // leave clean data for the other test files

async function logIn(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return page;
}

async function sql(text: string) {
  const client = new pg.Client({ connectionString: testUrl });
  await client.connect();
  try {
    return (await client.query(text)).rows;
  } finally {
    await client.end();
  }
}

const statusOf = async (id: number) => (await sql(`SELECT status FROM return_requests WHERE id = ${id}`))[0]?.status;

const ATTACKS = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "\"><svg onload=alert(1)>",
  "'; DROP TABLE orders; --",
  "' OR '1'='1' --",
  "{{7*7}} ${7*7} <%= 7*7 %>",
];

test("injection strings are stored as plain text and never run", async ({ browser }) => {
  const customer = await logIn(browser, "ayse@example.com");
  const support = await logIn(browser, "support@example.com");
  let dialogs = 0;
  support.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });

  for (const attack of ATTACKS) {
    const response = await customer.request.post("/api/returns", {
      data: { orderId: 1901, outcome: "refund", reasonCategory: "other", reason: attack, lines: [{ orderLineId: 4, quantity: 1 }] },
    });
    expect(response.status()).toBe(201);
    const { data } = await response.json();
    await support.goto(`/staff/returns/${data.id}`);
    await expect(support.locator("main")).toContainText(attack);
    await expect(support.locator("main img, main svg, main script")).toHaveCount(0);
    // only one request may wait per order, so decide this one before the next
    await support.request.patch(`/api/returns/${data.id}/status`, { data: { to: "Rejected" } });
  }
  expect(dialogs).toBe(0);
  expect(await sql("SELECT count(*)::int AS n FROM orders WHERE id = 1901")).toEqual([{ n: 1 }]);
});

test("a copied Server Action call does not work for anyone else", async ({ browser, playwright, baseURL }) => {
  const support = await logIn(browser, "support@example.com");
  const customer = await logIn(browser, "ayse@example.com");
  await support.goto("/staff/returns/1");
  await support.waitForLoadState("networkidle");

  // catch the real "Approve" call and stop it before it reaches the server
  let captured: { url: string; headers: Record<string, string>; body: Buffer } | undefined;
  await support.route("**/staff/returns/1", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    captured = { url: request.url(), headers: await request.allHeaders(), body: request.postDataBuffer() ?? Buffer.alloc(0) };
    await route.abort();
  });
  await support.getByRole("button", { name: "Approve" }).click();
  await expect.poll(() => captured).toBeDefined();
  const call = captured!; // eslint-disable-line @typescript-eslint/no-non-null-assertion
  const headers = Object.fromEntries(Object.entries(call.headers).filter(([key]) => !key.startsWith(":") && key !== "content-length"));

  const replay = async (change: Record<string, string>) => {
    const context = await playwright.request.newContext({ baseURL });
    await context.post(call.url, { headers: { ...headers, ...change }, data: call.body, maxRedirects: 0 });
    await context.dispose();
    return statusOf(1);
  };
  const cookieOf = async (page: Page) => (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");

  expect(await replay({ cookie: "" })).toBe("Requested"); // not logged in
  expect(await replay({ cookie: await cookieOf(customer) })).toBe("Requested"); // wrong role
  expect(await replay({ origin: "http://evil.example" })).toBe("Requested"); // another website
  expect(await replay({})).toBe("Approved"); // control: the real call still works
});

test("the session cookie is protected and server files cannot be fetched", async ({ browser, request }) => {
  const page = await logIn(browser, "ayse@example.com");
  const [cookie] = await page.context().cookies();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).toBe("");

  for (const path of ["/.env", "/..%2f.env", "/%2e%2e/%2e%2e/etc/passwd", "/db/seed.sql", "/.git/config"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBeGreaterThanOrEqual(400);
    expect(await response.text(), path).not.toMatch(/DATABASE_URL|password_hash|root:x|\[core\]/);
  }
});
